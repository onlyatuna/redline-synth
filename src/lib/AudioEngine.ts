import type { EngineConfig } from '../data/engines';
import { buildVoiceSpec, buildWorkletSource, VOICE_FLAGS } from './engineWorklet';

export type AcousticSpace = 'outdoor' | 'garage' | 'tunnel';

export interface EngineAudioUpdate {
  rpm: number;
  throttle: number;
  load: number;
  roughness: number;
  fuelCut: boolean;
  sparkCut?: boolean;
  shiftCut?: boolean;
  starter: boolean;
  coldStart?: boolean;
  tireSlip?: number;
  boost?: number;
  overrunPopGain?: number;
}

export interface EngineAudioTuningState {
  exhaustOpen?: number;
  turboGain?: number;
  reverbMix?: number;
  masterVolume?: number;
  overrunPopGain?: number;
}

const workletCache = new WeakMap<AudioContext, Promise<boolean>>();

function createSpaceImpulseResponse(ctx: AudioContext, space: AcousticSpace): AudioBuffer {
  const sr = ctx.sampleRate;
  const duration = space === 'tunnel' ? 1.4 : space === 'garage' ? 0.55 : 0.08;
  const len = Math.max(64, Math.floor(sr * duration));
  const buffer = ctx.createBuffer(2, len, sr);
  const decayTau = space === 'tunnel' ? 0.42 : space === 'garage' ? 0.14 : 0.015;

  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const env = Math.exp(-t / decayTau);
      const raw = (Math.random() * 2 - 1) * env;
      lp += 0.25 * (raw - lp);
      data[i] = lp * 0.45;
    }
    // Early wall reflections
    const earlyTimes = space === 'tunnel' ? [0.012, 0.029, 0.055, 0.095] : [0.008, 0.019, 0.036];
    for (let k = 0; k < earlyTimes.length; k++) {
      const idx = Math.floor((earlyTimes[k] + ch * 0.003) * sr);
      if (idx < len) data[idx] += (k % 2 === 0 ? 1 : -1) * 0.35 * Math.exp(-k * 0.4);
    }
  }
  return buffer;
}

function loadEngineWorklet(ctx: AudioContext): Promise<boolean> {
  const existing = workletCache.get(ctx);
  if (existing) return existing;

  let promise = Promise.resolve(false);
  if (ctx.audioWorklet && typeof AudioWorkletNode !== 'undefined') {
    const blob = new Blob([buildWorkletSource()], { type: 'application/javascript' });
    const url = URL.createObjectURL(blob);
    promise = ctx.audioWorklet
      .addModule(url)
      .then(() => true)
      .catch((err) => {
        console.error('[EngineAudio] Failed to load AudioWorklet:', err);
        return false;
      })
      .finally(() => {
        URL.revokeObjectURL(url);
      });
  }
  workletCache.set(ctx, promise);
  return promise;
}

export class EngineAudio {
  private ctx: AudioContext | null = null;
  private warmthShelf: BiquadFilterNode | null = null;
  private presenceCut: BiquadFilterNode | null = null;
  private dryGain: GainNode | null = null;
  private convolver: ConvolverNode | null = null;
  private wetGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private analyser: AnalyserNode | null = null;
  private masterGain: GainNode | null = null;

  private activeNode: AudioWorkletNode | null = null;
  private activeVoiceGain: GainNode | null = null;

  private sessionId = 0;
  private isPlaying = false;
  private space: AcousticSpace = 'garage';
  private tuning: Required<EngineAudioTuningState> = {
    exhaustOpen: 0.8,
    turboGain: 1.0,
    reverbMix: 0.16,
    masterVolume: 0.75,
    overrunPopGain: 0.75,
  };

  private computeWetGain(space: AcousticSpace, reverbMix: number): number {
    const mix = Math.max(0, reverbMix);
    if (space === 'outdoor') return 0;
    if (space === 'tunnel') return Math.min(1.0, mix * 2.8);
    return Math.min(0.65, mix * 1.5);
  }

  private ensureContext(): AudioContext {
    if (this.ctx) return this.ctx;

    const ctx = new AudioContext({ latencyHint: 'balanced' });

    const warmthShelf = ctx.createBiquadFilter();
    warmthShelf.type = 'lowshelf';
    warmthShelf.frequency.value = 110;
    warmthShelf.gain.value = 3.0;

    const presenceCut = ctx.createBiquadFilter();
    presenceCut.type = 'peaking';
    presenceCut.frequency.value = 3000;
    presenceCut.Q.value = 0.9;
    presenceCut.gain.value = -2.5;

    const dryGain = ctx.createGain();
    dryGain.gain.value = 1.0;

    const convolver = ctx.createConvolver();
    convolver.buffer = createSpaceImpulseResponse(ctx, this.space);

    const wetGain = ctx.createGain();
    wetGain.gain.value = this.computeWetGain(this.space, this.tuning.reverbMix);

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -6;
    compressor.knee.value = 14;
    compressor.ratio.value = 3;
    compressor.attack.value = 0.008;
    compressor.release.value = 0.2;

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;
    analyser.smoothingTimeConstant = 0.75;

    const masterGain = ctx.createGain();
    masterGain.gain.value = this.tuning.masterVolume;

    warmthShelf.connect(presenceCut);
    presenceCut.connect(dryGain);
    presenceCut.connect(convolver);
    convolver.connect(wetGain);
    dryGain.connect(compressor);
    wetGain.connect(compressor);
    compressor.connect(analyser);
    analyser.connect(masterGain);
    masterGain.connect(ctx.destination);

    this.ctx = ctx;
    this.warmthShelf = warmthShelf;
    this.presenceCut = presenceCut;
    this.dryGain = dryGain;
    this.convolver = convolver;
    this.wetGain = wetGain;
    this.compressor = compressor;
    this.analyser = analyser;
    this.masterGain = masterGain;

    return ctx;
  }

  private retireActiveVoice() {
    const node = this.activeNode;
    const gain = this.activeVoiceGain;
    this.activeNode = null;
    this.activeVoiceGain = null;

    if (gain && this.ctx) {
      const t = this.ctx.currentTime;
      try {
        gain.gain.cancelScheduledValues(t);
        gain.gain.setTargetAtTime(0, t, 0.035);
      } catch {
        // ignore if context closed
      }
    }

    if (node || gain) {
      setTimeout(() => {
        try {
          node?.port.postMessage({ type: 'dispose' });
          node?.disconnect();
          gain?.disconnect();
        } catch {
          // ignore
        }
      }, 180);
    }
  }

  async start(config: EngineConfig): Promise<boolean> {
    const currentSession = ++this.sessionId;
    const ctx = this.ensureContext();
    if (ctx.state === 'suspended') {
      try {
        await ctx.resume();
      } catch (err) {
        console.error('[EngineAudio] Failed to resume AudioContext:', err);
        return false;
      }
    }

    const loaded = await loadEngineWorklet(ctx);
    if (!loaded) return false;
    if (currentSession !== this.sessionId) return true;

    this.retireActiveVoice();

    const voiceGain = ctx.createGain();
    voiceGain.gain.value = 0;

    const spec = buildVoiceSpec(config);
    const node = new AudioWorkletNode(ctx, 'engine-synth-processor', {
      numberOfInputs: 0,
      numberOfOutputs: 1,
      outputChannelCount: [2],
      processorOptions: spec,
    });

    node.port.postMessage({
      type: 'tune',
      exhaustOpen: this.tuning.exhaustOpen,
      turboGain: this.tuning.turboGain,
      reverbMix: this.tuning.reverbMix,
      overrunPopGain: this.tuning.overrunPopGain,
    });

    node.connect(voiceGain);
    voiceGain.connect(this.warmthShelf!);

    const t = ctx.currentTime;
    voiceGain.gain.setValueAtTime(0, t);
    voiceGain.gain.setTargetAtTime(0.48, t, 0.008);

    this.activeNode = node;
    this.activeVoiceGain = voiceGain;
    this.isPlaying = true;
    return true;
  }

  async switchEngine(config: EngineConfig): Promise<boolean> {
    if (!this.isPlaying) return true;
    return this.start(config);
  }

  update(params: EngineAudioUpdate): void {
    if (!this.isPlaying || !this.activeNode || !this.ctx) return;
    const p = this.activeNode.parameters;
    const rpmParam = p.get('rpm');
    const thrParam = p.get('throttle');
    const loadParam = p.get('load');
    const roughParam = p.get('roughness');
    const flagsParam = p.get('flags');
    const slipParam = p.get('tireSlip');
    const boostParam = p.get('boost');
    const popGainParam = p.get('overrunPopGain');

    let flags = 0;
    if (params.fuelCut) flags |= VOICE_FLAGS.FUEL_CUT;
    if (params.starter) flags |= VOICE_FLAGS.STARTER;
    if (params.coldStart) flags |= VOICE_FLAGS.COLD_START;
    if (params.sparkCut) flags |= VOICE_FLAGS.SPARK_CUT;
    if (params.shiftCut) flags |= VOICE_FLAGS.SHIFT_CUT;

    if (rpmParam) rpmParam.value = params.rpm;
    if (thrParam) thrParam.value = params.throttle;
    if (loadParam) loadParam.value = params.load;
    if (roughParam) roughParam.value = params.roughness;
    if (flagsParam) flagsParam.value = flags;
    if (slipParam) slipParam.value = params.tireSlip ?? 0;
    if (boostParam) boostParam.value = params.boost ?? 0;
    if (popGainParam) popGainParam.value = params.overrunPopGain ?? this.tuning.overrunPopGain;
  }

  setSpace(space: AcousticSpace): void {
    this.space = space;
    if (!this.ctx || !this.convolver || !this.wetGain) return;
    this.convolver.buffer = createSpaceImpulseResponse(this.ctx, space);
    const targetWet = this.computeWetGain(space, this.tuning.reverbMix);
    this.wetGain.gain.setTargetAtTime(targetWet, this.ctx.currentTime, 0.05);
  }

  setTuning(next: EngineAudioTuningState): void {
    this.tuning = { ...this.tuning, ...next };
    if (typeof next.masterVolume === 'number' && this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(
        Math.max(0, Math.min(1.2, next.masterVolume)),
        this.ctx.currentTime,
        0.03
      );
    }
    if (typeof next.reverbMix === 'number' && this.wetGain && this.ctx) {
      const targetWet = this.computeWetGain(this.space, this.tuning.reverbMix);
      this.wetGain.gain.setTargetAtTime(targetWet, this.ctx.currentTime, 0.04);
    }
    if (this.activeNode) {
      this.activeNode.port.postMessage({
        type: 'tune',
        exhaustOpen: this.tuning.exhaustOpen,
        turboGain: this.tuning.turboGain,
        overrunPopGain: this.tuning.overrunPopGain,
      });
    }
  }

  triggerShiftClunk(intensity: number): void {
    this.activeNode?.port.postMessage({ type: 'shiftClunk', intensity });
  }

  triggerUpshiftBrap(intensity = 0.85): void {
    this.activeNode?.port.postMessage({ type: 'upshiftBrap', intensity });
  }

  triggerStartupBark(intensity = 1.0): void {
    this.activeNode?.port.postMessage({ type: 'startupBark', intensity });
  }

  triggerPop(intensity = 0.9): void {
    this.activeNode?.port.postMessage({ type: 'pop', intensity });
  }

  getWaveformData(target: Uint8Array<ArrayBuffer>): boolean {
    if (!this.analyser || !this.isPlaying) return false;
    this.analyser.getByteTimeDomainData(target);
    return true;
  }

  stop(): void {
    this.sessionId++;
    this.isPlaying = false;
    this.retireActiveVoice();
  }

  dispose(): void {
    this.sessionId++;
    this.isPlaying = false;
    try {
      this.activeNode?.port.postMessage({ type: 'dispose' });
      this.activeNode?.disconnect();
      this.activeVoiceGain?.disconnect();
    } catch {
      // ignore
    }
    this.activeNode = null;
    this.activeVoiceGain = null;

    const ctx = this.ctx;
    this.ctx = null;
    this.warmthShelf = null;
    this.presenceCut = null;
    this.dryGain = null;
    this.convolver = null;
    this.wetGain = null;
    this.compressor = null;
    this.analyser = null;
    this.masterGain = null;

    if (ctx && ctx.state !== 'closed') {
      ctx.close().catch(() => {});
    }
  }
}
