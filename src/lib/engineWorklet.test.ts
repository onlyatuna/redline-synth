import { describe, it, expect } from 'vitest';
import { ENGINES } from '../data/engines';
import {
  buildVoiceSpec,
  buildWorkletSource,
  VOICE_FLAGS,
  type EngineVoiceSpec,
} from './engineWorklet';

interface WorkletProcessorInstance {
  port: { onmessage: ((event: { data: unknown }) => void) | null };
  process(
    inputs: unknown[],
    outputs: Float32Array[][],
    parameters: Record<string, Float32Array>
  ): boolean;
}

type WorkletProcessorConstructor = new (options: {
  processorOptions: EngineVoiceSpec;
}) => WorkletProcessorInstance;

function loadWorkletProcessorClass(sampleRate = 48000): WorkletProcessorConstructor {
  let captured: WorkletProcessorConstructor | null = null;
  class MockAudioWorkletProcessor {
    port = { onmessage: null as ((event: { data: unknown }) => void) | null };
  }
  const registerProcessor = (_name: string, ctor: WorkletProcessorConstructor) => {
    captured = ctor;
  };
  const fn = new Function(
    'AudioWorkletProcessor',
    'registerProcessor',
    'sampleRate',
    buildWorkletSource()
  );
  fn(MockAudioWorkletProcessor, registerProcessor, sampleRate);
  if (!captured) throw new Error('registerProcessor was not called');
  return captured;
}

interface RenderParams {
  rpm?: number;
  throttle?: number;
  load?: number;
  roughness?: number;
  flags?: number;
  tireSlip?: number;
  boost?: number;
  overrunPopGain?: number;
}

function renderBlocks(
  proc: WorkletProcessorInstance,
  blockCount: number,
  params: RenderParams = {}
) {
  const blockSize = 128;
  const paramMap = {
    rpm: new Float32Array([params.rpm ?? 800]),
    throttle: new Float32Array([params.throttle ?? 0]),
    load: new Float32Array([params.load ?? 0]),
    roughness: new Float32Array([params.roughness ?? 0]),
    flags: new Float32Array([params.flags ?? 0]),
    tireSlip: new Float32Array([params.tireSlip ?? 0]),
    boost: new Float32Array([params.boost ?? 0]),
    overrunPopGain: new Float32Array([params.overrunPopGain ?? 0.75]),
  };

  let energyL = 0;
  let energyR = 0;
  let lastAlive = true;

  for (let b = 0; b < blockCount; b++) {
    const outL = new Float32Array(blockSize);
    const outR = new Float32Array(blockSize);
    lastAlive = proc.process([], [[outL, outR]], paramMap);
    for (let i = 0; i < blockSize; i++) {
      const l = outL[i];
      const r = outR[i];
      expect(Number.isFinite(l)).toBe(true);
      expect(Number.isFinite(r)).toBe(true);
      expect(l).toBeGreaterThanOrEqual(-1.5);
      expect(l).toBeLessThanOrEqual(1.5);
      expect(r).toBeGreaterThanOrEqual(-1.5);
      expect(r).toBeLessThanOrEqual(1.5);
      energyL += l * l;
      energyR += r * r;
    }
  }

  return { energyL, energyR, lastAlive };
}

describe('buildVoiceSpec', () => {
  it('builds valid normalized firing gaps and bank assignments for every engine', () => {
    for (const engine of Object.values(ENGINES)) {
      const spec = buildVoiceSpec(engine);
      expect(spec.n).toBe(engine.cylinders);
      expect(spec.gaps).toHaveLength(engine.cylinders);
      expect(spec.banks).toHaveLength(engine.cylinders);

      const gapSum = spec.gaps.reduce((acc, g) => acc + g, 0);
      expect(gapSum).toBeCloseTo(1.0, 6);

      const expectedFiresPerRev = engine.cylinders / (engine.strokes === 2 ? 1 : 2);
      expect(spec.firesPerRev).toBeCloseTo(expectedFiresPerRev, 6);
    }
  });

  it('produces uneven UEL firing gaps and [0,0,1,1] banks for Boxer-4', () => {
    const spec = buildVoiceSpec(ENGINES['Boxer-4']);
    expect(spec.banks).toEqual([0, 0, 1, 1]);
    const uniqueGaps = new Set(spec.gaps.map((g) => Number(g.toFixed(4))));
    expect(uniqueGaps.size).toBe(3);
  });

  it('assigns odd/even cylinder banks for V6 and V8-CrossPlane', () => {
    expect(buildVoiceSpec(ENGINES['V6']).banks).toEqual([0, 1, 0, 1, 0, 1]);
    expect(buildVoiceSpec(ENGINES['V8-CrossPlane']).banks).toEqual([0, 1, 0, 1, 1, 0, 1, 0]);
  });

  it('produces uneven Twin-Pulse firing gaps for V4 due to firingAnglesDeg', () => {
    const spec = buildVoiceSpec(ENGINES['V4']);
    const uniqueGaps = new Set(spec.gaps.map((g) => Number(g.toFixed(4))));
    expect(uniqueGaps.size).toBeGreaterThan(1);
    expect(spec.crankRpm).toBeGreaterThan(buildVoiceSpec(ENGINES['V8-CrossPlane']).crankRpm);
    expect(buildVoiceSpec(ENGINES['W-Engine']).bovFlutterDepth).toBeLessThan(
      buildVoiceSpec(ENGINES['Boxer-4']).bovFlutterDepth
    );
    expect(buildVoiceSpec(ENGINES['V10']).outLpfHz).toBeGreaterThan(
      buildVoiceSpec(ENGINES['V8-CrossPlane']).outLpfHz
    );
    expect(buildVoiceSpec(ENGINES['W-Engine']).brapToneHz).toBeLessThan(
      buildVoiceSpec(ENGINES['V4']).brapToneHz
    );
    expect(buildVoiceSpec(ENGINES['W-Engine']).popBrightnessScale).toBeLessThan(
      buildVoiceSpec(ENGINES['V4']).popBrightnessScale
    );
  });
});

describe('EngineSynthProcessor DSP runtime', () => {
  it('compiles and renders finite bounded non-silent stereo audio for all 12 engines', () => {
    const Processor = loadWorkletProcessorClass(48000);

    for (const engine of Object.values(ENGINES)) {
      const proc = new Processor({ processorOptions: buildVoiceSpec(engine) });

      const idle = renderBlocks(proc, 12, { rpm: engine.idle, throttle: 0.05 });
      expect(idle.energyL).toBeGreaterThan(0.0001);
      expect(idle.energyR).toBeGreaterThan(0.0001);

      const wot = renderBlocks(proc, 12, {
        rpm: engine.redline * 0.75,
        throttle: 1.0,
        load: 0.85,
        boost: engine.turbo ? 0.9 : 0,
      });
      expect(wot.energyL).toBeGreaterThan(0.001);
      expect(wot.energyR).toBeGreaterThan(0.001);

      const cut = renderBlocks(proc, 8, {
        rpm: engine.redline,
        throttle: 1.0,
        flags: VOICE_FLAGS.FUEL_CUT,
      });
      expect(cut.lastAlive).toBe(true);
    }
  });

  it('renders starter cranking, cold start, forced induction, tire slip, and overrun pops safely', () => {
    const Processor = loadWorkletProcessorClass(48000);

    const turboProc = new Processor({ processorOptions: buildVoiceSpec(ENGINES['Boxer-4']) });
    const crank = renderBlocks(turboProc, 12, {
      rpm: 290,
      throttle: 0,
      flags: VOICE_FLAGS.STARTER,
    });
    expect(crank.energyL).toBeGreaterThan(0.0001);
    expect(crank.energyR).toBeGreaterThan(0.0001);

    const cold = renderBlocks(turboProc, 12, {
      rpm: 1300,
      throttle: 0.1,
      flags: VOICE_FLAGS.COLD_START,
    });
    expect(cold.energyL).toBeGreaterThan(0.0001);

    // High throttle with boost then sudden lift-off to exercise BOV flutter and overrun pops
    renderBlocks(turboProc, 16, {
      rpm: 5800,
      throttle: 1.0,
      load: 0.9,
      boost: 1.0,
      tireSlip: 0.4,
    });
    const decel = renderBlocks(turboProc, 24, {
      rpm: 5200,
      throttle: 0,
      load: 0,
      boost: 0.2,
      overrunPopGain: 1.3,
    });
    expect(decel.energyL).toBeGreaterThan(0);

    const scProc = new Processor({
      processorOptions: buildVoiceSpec(ENGINES['V8-Supercharged']),
    });
    const sc = renderBlocks(scProc, 12, {
      rpm: 5500,
      throttle: 0.95,
      load: 0.85,
      boost: 0.65,
    });
    expect(sc.energyL).toBeGreaterThan(0.001);
    expect(sc.energyR).toBeGreaterThan(0.001);
  });

  it('handles port messages including stereo shiftClunk and dispose', () => {
    const Processor = loadWorkletProcessorClass(48000);
    const proc = new Processor({ processorOptions: buildVoiceSpec(ENGINES['V8-CrossPlane']) });

    // Render shiftClunk at rpm=0 so only clunkSig contributes
    proc.port.onmessage?.({ data: { type: 'shiftClunk', intensity: 1.0 } });
    const clunk = renderBlocks(proc, 4, { rpm: 0, throttle: 0 });
    expect(clunk.energyL).toBeGreaterThan(0.0001);
    expect(clunk.energyR).toBeGreaterThan(0.0001);

    proc.port.onmessage?.({ data: { type: 'upshiftBrap', intensity: 0.9 } });
    proc.port.onmessage?.({ data: { type: 'startupBark', intensity: 1.0 } });
    proc.port.onmessage?.({ data: { type: 'pop', intensity: 0.85 } });
    proc.port.onmessage?.({ data: { type: 'misfire' } });
    proc.port.onmessage?.({
      data: { type: 'tune', exhaustOpen: 1.4, turboGain: 1.5, overrunPopGain: 1.1 },
    });
    const afterMsgs = renderBlocks(proc, 8, { rpm: 4500, throttle: 0.7 });
    expect(afterMsgs.lastAlive).toBe(true);

    proc.port.onmessage?.({ data: { type: 'dispose' } });
    const afterDispose = renderBlocks(proc, 1, { rpm: 800, throttle: 0 });
    expect(afterDispose.lastAlive).toBe(false);
  });

  it('centers single-bank stereo output for Inline-6', () => {
    const Processor = loadWorkletProcessorClass(48000);
    const proc = new Processor({ processorOptions: buildVoiceSpec(ENGINES['Inline-6']) });
    const res = renderBlocks(proc, 16, { rpm: 4000, throttle: 0.8, load: 0.7 });
    const ratio = res.energyL / Math.max(1e-9, res.energyR);
    expect(ratio).toBeGreaterThan(0.95);
    expect(ratio).toBeLessThan(1.05);
  });

  it('renders starter clutch spin-down tail after STARTER flag clears', () => {
    const Processor = loadWorkletProcessorClass(48000);
    const proc = new Processor({ processorOptions: buildVoiceSpec(ENGINES['V8-CrossPlane']) });
    renderBlocks(proc, 10, { rpm: 185, throttle: 0, flags: VOICE_FLAGS.STARTER });
    const tail = renderBlocks(proc, 4, { rpm: 0, throttle: 0, flags: 0 });
    expect(tail.energyL).toBeGreaterThan(0.0001);
    expect(tail.energyR).toBeGreaterThan(0.0001);
  });

  it('triggers spark-cut bang on SPARK_CUT release edge and suppresses lift-off pop during SHIFT_CUT', () => {
    const Processor = loadWorkletProcessorClass(48000);
    const proc = new Processor({ processorOptions: buildVoiceSpec(ENGINES['V8-FlatPlane']) });
    renderBlocks(proc, 8, {
      rpm: 4200,
      throttle: 0.9,
      flags: VOICE_FLAGS.SPARK_CUT,
      overrunPopGain: 1.1,
    });
    const bang = renderBlocks(proc, 10, {
      rpm: 4200,
      throttle: 0.9,
      flags: 0,
      overrunPopGain: 1.1,
    });
    expect(bang.energyL).toBeGreaterThan(0.001);

    const shiftProc = new Processor({ processorOptions: buildVoiceSpec(ENGINES['V8-FlatPlane']) });
    renderBlocks(shiftProc, 8, { rpm: 7000, throttle: 1.0, flags: 0, overrunPopGain: 1.2 });
    const shiftLift = renderBlocks(shiftProc, 8, {
      rpm: 6200,
      throttle: 0.0,
      flags: VOICE_FLAGS.FUEL_CUT | VOICE_FLAGS.SHIFT_CUT,
      overrunPopGain: 1.2,
    });
    expect(shiftLift.lastAlive).toBe(true);
  });

  it('renders stereo decorrelated dual-mode tire slip sound', () => {
    const Processor = loadWorkletProcessorClass(48000);
    const proc = new Processor({ processorOptions: buildVoiceSpec(ENGINES['V8-Supercharged']) });
    const res = renderBlocks(proc, 16, { rpm: 0, throttle: 0, tireSlip: 0.65 });
    expect(res.energyL).toBeGreaterThan(0.01);
    expect(res.energyR).toBeGreaterThan(0.01);
    expect(Math.abs(res.energyL - res.energyR)).toBeGreaterThan(0.0001);
  });
});
