import type { EngineConfig } from '../data/engines';
import { getCrankProfile } from '../utils/engineUtils';

export const VOICE_FLAGS = {
  MUTE: 1,
  FUEL_CUT: 2,
  STARTER: 4,
  COLD_START: 8,
  SPARK_CUT: 16,
  SHIFT_CUT: 32,
} as const;

export interface EngineVoiceSpec {
  n: number;
  gaps: number[];
  banks: number[];
  cycle: number;
  firesPerRev: number;
  idle: number;
  redline: number;
  pipe: number;
  rasp: number;
  muffle: number;
  body: number;
  raspG: number;
  hp: number;
  tube: number;
  mech: number;
  lope: number;
  turbo: number;
  supercharged: number;
  crankRpm: number;
  bovFlutterDepth: number;
  isRotary: number;
  outLpfHz: number;
  muffleMaxHz: number;
  brapDurationSec: number;
  brapToneHz: number;
  brapLowWeight: number;
  popBrightnessScale: number;
  burstRate: number;
  tailRate: number;
  burstGain: number;
  tailGain: number;
  tailSec: number;
  seed: number;
}

export function buildVoiceSpec(config: EngineConfig): EngineVoiceSpec {
  const n = Math.max(1, Math.min(32, config.cylinders | 0));
  const cycle = config.strokes === 2 ? 360 : 720;
  const order =
    config.firingOrder.length === n
      ? config.firingOrder
      : Array.from({ length: n }, (_, i) => i + 1);

  const rawAngles =
    config.firingAnglesDeg && config.firingAnglesDeg.length === n
      ? config.firingAnglesDeg
      : order.map((_, i) => (i * cycle) / n);
  const banksRaw = order.map((cylNum, i) => {
    if (n < 2) return 0;
    if (config.bankNumbering === 'odd-even' || config.layout === 'boxer') {
      return cylNum % 2 === 0 ? 1 : 0;
    }
    if (config.layout === 'v' || config.layout === 'w') {
      if (n === 2) return i % 2;
      return cylNum > Math.ceil(n / 2) ? 1 : 0;
    }
    return 0;
  });

  const phaseOffset =
    config.layout === 'boxer' && config.bankPhaseOffsetDeg && n >= 4
      ? order.map((_, i) => (banksRaw[i] === 1 ? config.bankPhaseOffsetDeg! : 0))
      : order.map(() => 0);

  const sorted = rawAngles
    .map((deg, i) => [(deg + phaseOffset[i]) / cycle, banksRaw[i]] as [number, number])
    .sort((a, b) => a[0] - b[0]);

  const gaps = sorted.map((item, i) =>
    i + 1 < n ? sorted[i + 1][0] - item[0] : 1 + sorted[0][0] - item[0]
  );

  const cc = config.displacementCc || n * 500;
  const pipe = config.audio.pipeHz;

  return {
    n,
    gaps,
    banks: sorted.map((item) => item[1]),
    cycle,
    firesPerRev: n / (cycle / 360),
    idle: config.idle,
    redline: config.redline,
    pipe,
    rasp: pipe * config.audio.raspMult,
    muffle: pipe * config.audio.muffleMult,
    body: config.audio.bodyGain,
    raspG: config.audio.raspGain,
    hp: cc <= 1200 ? 65 : cc <= 3000 ? 50 : 38,
    tube: Math.max(0.0012, 0.0016 + 0.00085 * Math.log(cc / 50)),
    mech: 1,
    lope: config.audio.lope,
    turbo: config.turbo ? 1 : 0,
    supercharged: config.supercharged ? 1 : 0,
    crankRpm: getCrankProfile(config).crankRpm,
    bovFlutterDepth: config.id === 'W-Engine' ? 0.15 : 0.75,
    isRotary: config.layout === 'rotary' ? 1 : 0,
    outLpfHz:
      config.redline >= 8500 || config.supercharged
        ? 6200
        : config.redline >= 7000
          ? 5400
          : 4800,
    muffleMaxHz: config.redline >= 8500 || config.supercharged ? 4800 : 4000,
    brapDurationSec:
      config.id === 'V8-FlatPlane'
        ? 0.032
        : config.id === 'V12'
          ? 0.036
          : config.id === 'V10'
            ? 0.022
            : config.id === 'W-Engine'
              ? 0.052
              : config.id === 'V4'
                ? 0.042
                : 0.04,
    brapToneHz:
      config.id === 'W-Engine'
        ? 580
        : config.id === 'V4'
          ? 2900
          : config.id === 'V8-FlatPlane' || config.id === 'V12'
            ? 2600
            : config.id === 'V10'
              ? 1800
              : Math.min(2600, Math.max(900, pipe * 14)),
    brapLowWeight:
      config.id === 'W-Engine'
        ? 0.72
        : config.id === 'V10'
          ? 0.28
          : config.id === 'V8-FlatPlane' || config.id === 'V12' || config.id === 'V4'
            ? 0.34
            : 0.45,
    popBrightnessScale:
      config.id === 'W-Engine'
        ? 0.48
        : config.turbo
          ? 0.72
          : config.layout === 'rotary' || config.redline >= 8500
            ? 1.22
            : 1.0,
    burstRate: config.overrun.burstRate,
    tailRate: config.overrun.tailRate,
    burstGain: config.overrun.burstGain,
    tailGain: config.overrun.tailGain,
    tailSec: config.overrun.tailSec,
    seed: (Date.now() ^ (cc * 2654435761)) | 0,
  };
}

export function buildWorkletSource(): string {
  return `
function createVoiceDsp(sampleRate, spec) {
  const sin = Math.sin;
  const cos = Math.cos;
  const exp = Math.exp;
  const floor = Math.floor;
  const min = Math.min;
  const max = Math.max;
  const sqrt = Math.sqrt;
  const TWO_PI = Math.PI * 2;
  const CTRL_BLOCK = 128;
  const INV_SR = 1 / sampleRate;
  const CTRL_DT = CTRL_BLOCK / sampleRate;

  const n = spec.n | 0;
  const gaps = new Float64Array(spec.gaps);
  const banks = new Uint8Array(spec.banks);
  let hasDualBank = 0;
  for (let i = 0; i < n; i++) {
    if (banks[i] === 1) {
      hasDualBank = 1;
      break;
    }
  }
  const crossMain = hasDualBank ? 0.64 : 0.5;
  const crossSide = hasDualBank ? 0.36 : 0.5;
  const idleRpm = spec.idle || 800;
  const redline = spec.redline || 7000;
  const pipeHz = spec.pipe || 110;
  const raspHz = spec.rasp || 850;
  const muffleBaseHz = spec.muffle || 1200;
  const bodyGain = spec.body || 1.0;
  const raspGain = spec.raspG || 0.65;
  const lopeAmt = spec.lope || 0.1;
  const hasTurbo = spec.turbo ? 1 : 0;
  const hasSupercharger = spec.supercharged ? 1 : 0;
  const firesPerRev = spec.firesPerRev || 4;
  const crankRpm = spec.crankRpm || 215;
  const bovFlutterDepth = spec.bovFlutterDepth ?? 0.75;
  const isRotary = spec.isRotary ? 1 : 0;
  const outLpfHz = spec.outLpfHz || 5000;
  const muffleMaxHz = spec.muffleMaxHz || 4200;
  const brapDurationSec = spec.brapDurationSec || 0.04;
  const brapToneHz = spec.brapToneHz || min(2600, max(900, pipeHz * 14));
  const brapLowWeight = spec.brapLowWeight ?? 0.45;
  const popBrightnessScale = spec.popBrightnessScale ?? 1.0;
  const pipeScale = min(1.75, max(0.65, pipeHz / 115));
  const hasMech = spec.mech ? 1 : 0;
  const burstRate = spec.burstRate ?? 1.0;
  const tailRate = spec.tailRate ?? 0.85;
  const burstGain = spec.burstGain ?? 0.95;
  const tailGain = spec.tailGain ?? 0.75;
  const tailSec = spec.tailSec ?? 1.6;

  let rngState = (spec.seed | 0) || 49734321;
  function rand() {
    rngState ^= rngState << 13;
    rngState ^= rngState >>> 17;
    rngState ^= rngState << 5;
    return rngState * 4.656612873e-10; // ~[-1, 1]
  }

  const cylGainTol = new Float64Array(n);
  const cylTimeTol = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    cylGainTol[i] = 0.88 + 0.24 * (rand() * 0.5 + 0.5);
    cylTimeTol[i] = 1 + 0.014 * rand();
  }

  // 16 biquads * 9 floats = 144 floats
  // Layout per biquad (offset = idx * 9):
  // [0]=b0, [1]=b1, [2]=b2, [3]=a1, [4]=a2, [5]=x1, [6]=x2, [7]=y1, [8]=y2
  // Indices:
  // 0: Bank L pipe BP (0)
  // 1: Bank L rasp BP (9)
  // 2: Bank L muffle LP1 (18)
  // 3: Bank L muffle LP2 (27)
  // 4: Bank R pipe BP (36)
  // 5: Bank R rasp BP (45)
  // 6: Bank R muffle LP1 (54)
  // 7: Bank R muffle LP2 (63)
  // 8: Intake roar BP (72)
  // 9: Turbo hiss BP (81)
  // 10: BOV flutter BP (90)
  // 11: Pop noise LP (99)
  // 12: Out L HPF (108)
  // 13: Out R HPF (117)
  // 14: Out L LPF (126)
  // 15: Out R LPF (135)
  // 16: Brap noise LP (144)
  // 17: Bark noise LP (153)
  // 18: Tire scrub L BP (162)
  // 19: Tire scrub R BP (171)
  // 20: Pop voice 1 LP (180)
  // 21: Pop voice 2 LP (189)
  // 22: Tire squeal L BP (198)
  // 23: Tire squeal R BP (207)
  const bq = new Float64Array(216);
  const popBqOffsets = [99, 180, 189];
  function setBiquad(offset, type, freq, q) {
    const clampedFreq = min(max(freq, 20), sampleRate * 0.44);
    const w0 = (TWO_PI * clampedFreq) / sampleRate;
    const cs = cos(w0);
    const alpha = sin(w0) / (2 * max(0.1, q));
    const a0 = 1 + alpha;
    if (type === 2) {
      // highpass
      bq[offset] = (1 + cs) / 2 / a0;
      bq[offset + 1] = -(1 + cs) / a0;
      bq[offset + 2] = bq[offset];
    } else if (type === 1) {
      // bandpass
      bq[offset] = alpha / a0;
      bq[offset + 1] = 0;
      bq[offset + 2] = -alpha / a0;
    } else {
      // lowpass
      bq[offset] = (1 - cs) / 2 / a0;
      bq[offset + 1] = (1 - cs) / a0;
      bq[offset + 2] = bq[offset];
    }
    bq[offset + 3] = (-2 * cs) / a0;
    bq[offset + 4] = (1 - alpha) / a0;
  }

  function runBiquad(offset, x) {
    const y =
      bq[offset] * x +
      bq[offset + 1] * bq[offset + 5] +
      bq[offset + 2] * bq[offset + 6] -
      bq[offset + 3] * bq[offset + 7] -
      bq[offset + 4] * bq[offset + 8];
    bq[offset + 6] = bq[offset + 5];
    bq[offset + 5] = x;
    bq[offset + 8] = bq[offset + 7];
    bq[offset + 7] = y;
    return y;
  }

  function softClip(x) {
    const p = x > 3 ? 3 : x < -3 ? -3 : x;
    return (p * (27 + p * p)) / (27 + 9 * p * p);
  }

  // Static filters
  setBiquad(99, 0, 2200, 0.7);
  setBiquad(108, 2, spec.hp || 50, 0.7);
  setBiquad(117, 2, spec.hp || 50, 0.7);
  setBiquad(126, 0, outLpfHz, 0.65);
  setBiquad(135, 0, outLpfHz, 0.65);
  setBiquad(144, 0, brapToneHz, 0.85);
  setBiquad(153, 0, min(3200, max(1100, pipeHz * 16)), 0.8);
  setBiquad(162, 1, 750, 1.6);
  setBiquad(171, 1, 790, 1.6);
  setBiquad(180, 0, 2200, 0.7);
  setBiquad(189, 0, 2200, 0.7);
  setBiquad(198, 1, 1300, 6.5);
  setBiquad(207, 1, 1340, 6.5);
  for (let bank = 0; bank < 2; bank++) {
    const bankMult = bank ? 1.07 : 1.0;
    setBiquad(bank * 36, 1, pipeHz * bankMult, 1.1);
    setBiquad(bank * 36 + 9, 1, raspHz * bankMult, 1.4);
  }

  // Exhaust delay lines
  const TUBE_SIZE = 4096;
  const TUBE_MASK = TUBE_SIZE - 1;
  const tubeL = new Float32Array(TUBE_SIZE);
  const tubeR = new Float32Array(TUBE_SIZE);
  const delayL = min(TUBE_SIZE - 2, max(8, floor((spec.tube || 0.002) * sampleRate)));
  const delayR = min(TUBE_SIZE - 2, max(8, floor((spec.tube || 0.002) * sampleRate * 0.83)));
  const tubeDamp = 1 - exp((-TWO_PI * 3200) / sampleRate);

  function makeResonator(freq, bw) {
    const r = exp((-Math.PI * bw) / sampleRate);
    return [2 * r * cos((TWO_PI * freq) / sampleRate), -r * r];
  }
  const [res1A1, res1A2] = makeResonator(1900, 280);
  const [res2A1, res2A2] = makeResonator(3100, 420);

  // Runtime parameters & tuning
  const params = new Float64Array(8); // rpm, thr, load, rough, flags, tireSlip, boost, overrunPopGain
  let exhaustOpen = 0.8; // 0.3..1.8
  let turboGain = 1.0;   // 0..2
  let overrunPopGain = 0.75; // 0..1.5
  let userPopGain = 1.0;

  // State variables
  let crankPos = 0;
  let cylCursor = 0;
  let nextGap = gaps[0];
  let misfireFlag = 0;

  let smoothThr = 0;
  let smoothRpm = idleRpm;
  let smoothLoad = 0;
  let lopeWalk = 0;
  let lopeVel = 0;
  let lopePhase = 0;
  let cutEnv = 0;

  let h0 = 0, y0 = 0, b0 = 0, v0 = 0, w0 = 0, k0 = 0;
  let decaySlow = 0.9, decayFast = 0.5, decayRasp = 0.5;
  let dcInL = 0, dcOutL = 0, dcInR = 0, dcOutR = 0;
  let tubeIdx = 0, tubeLpL = 0, tubeLpR = 0;

  let boost = 0, turboPhase = 0, bovEnv = 0, bovClock = 0;
  let scPhase = 0;
  let smoothTireSlip = 0;
  let tirePhase1L = 0, tirePhase2L = 0, tirePhase1R = 0, tirePhase2R = 0;
  let tireMod = 0, tireAmpMod = 0, lastTireScrubHz = -1;
  const tireSlipAlpha = 1 - exp(-1 / (0.015 * sampleRate));
  const tireModAlpha = 1 - exp((-TWO_PI * 32) / sampleRate);
  const tireAmpAlpha = 1 - exp((-TWO_PI * 18) / sampleRate);
  let prevThr = 0, lastLiftTime = -9, simTime = 0;
  let popEnv = 0, popClock = 0, popAmp = 0, lastPopTime = -9, popDelay = 0, pendingPopAmp = 0;
  let popPitch = 95, popPhase = 0, popNoiseDecay = 0.996, popThumpDecay = 0.025, popBright = 0.65, popPan = 0.5, popClusterLeft = 0;
  const popEnvs = new Float64Array(3);
  const popClocks = new Float64Array(3);
  const popPhases = new Float64Array(3);
  const popAmps = new Float64Array(3);
  const popPitches = new Float64Array(3);
  const popNoiseDecays = new Float64Array(3);
  const popThumpDecays = new Float64Array(3);
  const popBrights = new Float64Array(3);
  const popPans = new Float64Array(3);
  let popVoiceCursor = 0;
  let overrunPopChance = 0;
  let clunkEnv = 0, clunkPhase = 0, clunkAmp = 0;
  let brapEnv = 0, brapClock = 0, brapPhase = 0, brapAmp = 0;
  let wasSparkCut = false;

  let res1Y1 = 0, res1Y2 = 0, res2Y1 = 0, res2Y2 = 0, mechPulse = 0;
  let ctrlCounter = 0;

  let rpmRatio = 0;
  let fireHz = 40;
  let phaseStep = 0;
  let pulseGainScale = 1;
  let raspSatDrive = 2.0;
  let pipeResonance = 2.2;
  let outNorm = 0.75;
  let satDrive = 1.5;
  let intakeLevel = 0;
  let idleFactor = 0;
  let decelFade = 0;
  let tubeFeedback = 0.58;
  let starterPhase = 0;
  let starterCylPos = 0;
  let starterCylIdx = 0;
  let compThumpPhase = 0;
  let crankRevPhase = 0;
  let ringPhase = 0;
  let motorPhase = 0;
  let commPhase = 0;
  let starterClock = 0;
  let starterSpinDownEnv = 0;
  let wasStarter = false;
  let stLp = 0;
  let stHp = 0;
  let stHpPrev = 0;
  let coldEnv = 0;

  const crankRevHz = crankRpm / 60;
  const compHz = crankRevHz * firesPerRev;
  const gmfRingBase = crankRevHz * 114;
  const gmfInternalBase = crankRevHz * 380;
  const commBase = gmfInternalBase * 1.85;
  const starterSpinDownDecay = exp(-1 / (0.09 * sampleRate));
  let barkEnv = 0, barkClock = 0, barkAmp = 0;
  let fundPhase = 0;
  let raspEnv = 0;
  let mechEnv = 0;
  let lastMuffleHz = -1;
  let lastIntakeHz = -1;

  const bovDecay = exp(-1 / (0.28 * sampleRate));
  const clunkDecay = exp(-1 / (0.045 * sampleRate));
  const brapDecay = exp(-1 / (0.022 * sampleRate));
  const barkDecay = exp(-1 / (0.14 * sampleRate));
  const stLpAlpha = 1 - exp((-TWO_PI * 2400) / sampleRate);
  const stHpAlpha = exp((-TWO_PI * 450) / sampleRate);
  const coldAlpha = 1 - exp(-CTRL_DT / 0.4);
  const thrAlpha = 1 - exp(-CTRL_DT / 0.035);
  const rpmAlpha = 1 - exp(-CTRL_DT / 0.025);
  const loadAlpha = 1 - exp(-CTRL_DT / 0.05);

  function spawnPop(amp, allowCluster, forceCrisp) {
    const r = forceCrisp ? 0.5 + 0.5 * (rand() * 0.5 + 0.5) : rand() * 0.5 + 0.5;
    const r2 = rand() * 0.5 + 0.5;
    const slot = popVoiceCursor;
    popVoiceCursor = (popVoiceCursor + 1) % 3;
    popEnvs[slot] = 1;
    popClocks[slot] = 0;
    popPhases[slot] = 0;
    popAmps[slot] = amp;
    lastPopTime = simTime;
    popPans[slot] = 0.25 + 0.5 * (rand() * 0.5 + 0.5);

    const popBq = popBqOffsets[slot];
    if (r < 0.45) {
      // Low-frequency pop
      popPitches[slot] = (65 + 30 * r2) * pipeScale;
      popNoiseDecays[slot] = exp(-1 / ((0.014 + 0.006 * r2) * sampleRate));
      popThumpDecays[slot] = 0.032 + 0.01 * r2;
      popBrights[slot] = 0.35 * popBrightnessScale;
      setBiquad(popBq, 0, (1200 + 500 * r2) * popBrightnessScale, 0.8);
    } else if (r < 0.83) {
      // Mid-frequency pop
      popPitches[slot] = (95 + 40 * r2) * pipeScale;
      popNoiseDecays[slot] = exp(-1 / ((0.007 + 0.005 * r2) * sampleRate));
      popThumpDecays[slot] = 0.02 + 0.008 * r2;
      popBrights[slot] = 0.65 * popBrightnessScale;
      setBiquad(popBq, 0, (1900 + 700 * r2) * popBrightnessScale, 0.9);
    } else {
      // High-frequency crack
      popPitches[slot] = (125 + 40 * r2) * pipeScale;
      popNoiseDecays[slot] = exp(-1 / ((0.0035 + 0.0025 * r2) * sampleRate));
      popThumpDecays[slot] = 0.012 + 0.006 * r2;
      popBrights[slot] = 0.95 * popBrightnessScale;
      setBiquad(popBq, 0, (2700 + 800 * r2) * popBrightnessScale, 1.0);
    }

    if (allowCluster && rand() > 0.2) {
      popClusterLeft = rand() > 0.45 ? 2 : 1;
      popDelay = 0.035 + 0.055 * (rand() * 0.5 + 0.5);
      pendingPopAmp = amp * (0.65 + 0.55 * (rand() * 0.5 + 0.5));
    }
  }

  return {
    setParams(rpm, thr, load, rough, flags, tireSlip, boostParam, popGainParam) {
      params[0] = rpm;
      params[1] = thr;
      params[2] = load;
      params[3] = rough;
      params[4] = flags;
      params[5] = tireSlip;
      params[6] = boostParam;
      params[7] = popGainParam;
    },
    setTune(msg) {
      if (typeof msg.exhaustOpen === 'number') exhaustOpen = min(1.8, max(0.3, msg.exhaustOpen));
      if (typeof msg.turboGain === 'number') turboGain = min(2.0, max(0.0, msg.turboGain));
      if (typeof msg.overrunPopGain === 'number') userPopGain = min(1.5, max(0.0, msg.overrunPopGain));
    },
    triggerPop(intensity) {
      const amp = min(1.8, max(0.25, intensity || 0.9));
      spawnPop(amp, true);
    },
    triggerShiftClunk(intensity) {
      clunkEnv = 1;
      clunkPhase = 0;
      clunkAmp = min(1.2, max(0.15, intensity || 0.6));
    },
    triggerUpshiftBrap(intensity) {
      brapEnv = 1;
      brapClock = 0;
      brapPhase = 0;
      brapAmp = min(1.3, max(0.15, intensity || 0.85));
      if (hasTurbo && boost > 0.2) {
        bovEnv = max(bovEnv, boost * 0.3 * turboGain);
      }
    },
    triggerStartupBark(intensity) {
      barkEnv = 1;
      barkClock = 0;
      barkAmp = min(1.4, max(0.3, intensity || 1.0));
    },
    misfire() {
      misfireFlag = 1;
      if (rand() > 0.3) {
        popDelay = 0.04 + 0.04 * (rand() + 1);
        pendingPopAmp = 0.6 + 0.35 * (rand() + 1);
      }
    },
    render(outL, outR, numSamples) {
      const flags = params[4] | 0;
      if (flags & 1) {
        outL.fill(0);
        outR.fill(0);
        return;
      }
      const isFuelCut = (flags & 2) !== 0;
      const isStarter = (flags & 4) !== 0;
      const isColdStart = (flags & 8) !== 0;
      const isSparkCut = (flags & 16) !== 0;
      const isShiftCut = (flags & 32) !== 0;
      const isAnyCut = isFuelCut || isSparkCut;
      const rough = min(1, max(0, params[3]));

      for (let i = 0; i < numSamples; i++) {
        if (ctrlCounter-- <= 0) {
          ctrlCounter = CTRL_BLOCK - 1;
          simTime += CTRL_DT;

          const rawThr = min(1, max(0, params[1]));
          overrunPopGain = min(1.5, max(0, params[7] * userPopGain));
          if (!isShiftCut && rawThr < 0.15 && prevThr >= 0.15) {
            lastLiftTime = simTime;
            if (prevThr >= 0.35 && rpmRatio > 0.38 && overrunPopGain > 0.01 && simTime - lastPopTime > 0.08) {
              const instantChance = min(0.95, 0.35 * burstRate * overrunPopGain);
              if (rand() * 0.5 + 0.5 < instantChance) {
                const instAmp = burstGain * min(1.4, exhaustOpen) * min(1.3, overrunPopGain);
                spawnPop(instAmp, false, true);
              }
            }
          }
          prevThr = rawThr;

          smoothThr += ((isAnyCut ? 0.04 : rawThr) - smoothThr) * thrAlpha;
          smoothLoad += (min(1, max(0, params[2])) - smoothLoad) * loadAlpha;
          cutEnv += ((isAnyCut ? 1 : 0) - cutEnv) * 0.14;

          if (wasSparkCut && !isSparkCut && overrunPopGain > 0.01) {
            spawnPop(
              min(1.35, 0.72 * burstGain * min(1.3, exhaustOpen) * overrunPopGain),
              false,
              true
            );
          }
          wasSparkCut = isSparkCut;

          lopeVel += rand() * 0.04 - lopeWalk * 0.002 - lopeVel * 0.02;
          lopeWalk = min(1.5, max(-1.5, lopeWalk + lopeVel * CTRL_DT * 8));
          lopePhase += CTRL_DT * TWO_PI * 1.7;
          if (lopePhase > TWO_PI) lopePhase -= TWO_PI;

          const targetRpm = max(isStarter ? 240 : idleRpm * 0.45, params[0]);
          smoothRpm += (targetRpm - smoothRpm) * rpmAlpha;

          idleFactor = max(0, 1 - (smoothRpm - idleRpm) / (idleRpm * 0.8));
          const modRpm =
            smoothRpm *
            (1 + idleFactor * (lopeWalk * 0.05 + 0.012 * sin(lopePhase)) * (1 + 2 * rough)) *
            (1 - 0.018 * cutEnv);

          rpmRatio = min(1.2, modRpm / redline);
          fireHz = max(4, (modRpm / 60) * firesPerRev);
          phaseStep = ((modRpm / 60) * (360 / spec.cycle)) * INV_SR;
          pulseGainScale = min(2.0, sqrt(60 / fireHz));

          const slowTime = min(0.018, max(0.0012, 0.42 / fireHz));
          decaySlow = exp(-1 / (slowTime * sampleRate));
          decayFast = exp(-(1 / slowTime + 1 / 0.0006) / sampleRate);
          decayRasp = exp(-1 / (sampleRate * min(0.002, max(0.00035, (0.22 - 0.04 * coldEnv) / fireHz))));

          const loadBoost = smoothLoad * 0.35;
          coldEnv += ((isColdStart ? 1 : 0) - coldEnv) * coldAlpha;
          const muffleHz = min(
            muffleMaxHz,
            max(
              240,
              muffleBaseHz *
                (0.35 + 0.55 * exhaustOpen) *
                (0.28 + 0.75 * smoothThr + 1.05 * rpmRatio * (0.35 + 0.65 * smoothThr) + loadBoost * 0.5) *
                (1 + 0.32 * coldEnv)
            )
          );
          if (Math.abs(muffleHz - lastMuffleHz) > 6) {
            lastMuffleHz = muffleHz;
            for (let bank = 0; bank < 2; bank++) {
              setBiquad(bank * 36 + 18, 0, muffleHz, 0.65);
              setBiquad(bank * 36 + 27, 0, min(muffleMaxHz, muffleHz * 1.35), 0.65);
            }
          }

          const intakeHz = 280 + 1100 * rpmRatio + smoothLoad * 250;
          if (Math.abs(intakeHz - lastIntakeHz) > 10) {
            lastIntakeHz = intakeHz;
            setBiquad(72, 1, intakeHz, 0.9);
          }
          if (hasTurbo) {
            setBiquad(81, 1, 1800 + 2200 * boost, 1.8);
            setBiquad(90, 1, 1650, 0.9);
          }
          if (smoothTireSlip > 0.002) {
            const scrubHz = 550 + 800 * smoothTireSlip;
            if (Math.abs(scrubHz - lastTireScrubHz) > 15) {
              lastTireScrubHz = scrubHz;
              setBiquad(162, 1, scrubHz, 1.6);
              setBiquad(171, 1, scrubHz * 1.05, 1.6);
              const squealCenterHz = 1180 + 520 * smoothTireSlip;
              setBiquad(198, 1, squealCenterHz, 6.5);
              setBiquad(207, 1, squealCenterHz * 1.024, 6.5);
            }
          }

          tubeFeedback = 0.58 + 0.14 * smoothThr;
          decelFade = (1 - smoothThr) * min(1, max(0, (rpmRatio - 0.35) * 3));
          raspEnv = max(0.28 * coldEnv, min(1, smoothThr * 0.9 + max(0, rpmRatio - 0.22) * 0.75));
          mechEnv = min(1, max(0, (rpmRatio - 0.18) * 2.5));
          const raspIntensity = raspGain * (0.75 + 0.45 * exhaustOpen);
          raspSatDrive = (1.35 - 0.35 * smoothThr) * raspIntensity * (0.15 + 0.85 * raspEnv);
          pipeResonance = 2.1 * bodyGain * (1 - 0.45 * smoothThr) * (0.7 + 0.3 * exhaustOpen) * (1 + 0.28 * coldEnv);

          satDrive = (1.35 + 0.65 * smoothThr + 0.3 * smoothLoad) * raspGain;
          outNorm =
            0.74 *
            (0.7 + 0.3 * max(smoothThr, 0.25 + 0.4 * rpmRatio)) *
            (softClip(satDrive) > 0 ? 1 / softClip(satDrive) : 1);
          intakeLevel = (smoothThr * 0.7 + smoothLoad * 0.3) * rpmRatio * 0.04;

          const sinceLift = simTime - lastLiftTime;
          overrunPopChance =
            overrunPopGain > 0.01 && rawThr < 0.1 && rpmRatio > 0.30 && sinceLift < tailSec
              ? (2.4 / fireHz) * (1 - sinceLift / tailSec) * tailRate * overrunPopGain
              : 0;

          if (popDelay > 0) {
            popDelay -= CTRL_DT;
            if (popDelay <= 0) {
              const allowMore = popClusterLeft > 1;
              if (popClusterLeft > 0) popClusterLeft--;
              spawnPop(pendingPopAmp, false, false);
              if (allowMore) {
                popDelay = 0.035 + 0.055 * (rand() * 0.5 + 0.5);
                pendingPopAmp *= 0.75 + 0.4 * (rand() * 0.5 + 0.5);
              }
            }
          }

          if (hasTurbo || hasSupercharger) {
            const targetBoost = min(1.2, max(0, params[6]));
            boost += (targetBoost - boost) * (1 - exp(-CTRL_DT / 0.05));
            if (hasTurbo && rawThr < 0.15 && simTime - lastLiftTime < CTRL_DT * 1.5 && boost > 0.25) {
              bovEnv = boost * turboGain;
              bovClock = 0;
            }
          }
        }

        // Starter cranking (compression pulse, gear mesh, commutator)
        let starterSig = 0;
        if (isStarter) {
          if (!wasStarter) {
            starterClock = 0;
            starterPhase = 0;
            starterCylPos = 0;
            starterCylIdx = 0;
            compThumpPhase = 0;
            crankRevPhase = 0;
            ringPhase = 0;
            motorPhase = 0;
            commPhase = 0;
            starterSpinDownEnv = 0;
          }
          wasStarter = true;

          starterCylPos += crankRevHz * (360 / spec.cycle) * INV_SR;
          const activeStarterGap = max(0.01, gaps[starterCylIdx]);
          if (starterCylPos >= activeStarterGap) {
            starterCylPos -= activeStarterGap;
            starterCylIdx = starterCylIdx + 1 < n ? starterCylIdx + 1 : 0;
          }
          starterPhase = min(1, starterCylPos / max(0.01, gaps[starterCylIdx]));
          crankRevPhase += crankRevHz * INV_SR;
          if (crankRevPhase >= 1) crankRevPhase -= 1;

          const compRaw = 0.5 + 0.5 * sin(TWO_PI * starterPhase);
          const revMod = 0.8 + 0.2 * sin(TWO_PI * crankRevPhase);
          const compLoad = compRaw * compRaw * revMod;
          const speedMod = 1 - 0.16 * compLoad;

          ringPhase += gmfRingBase * speedMod * INV_SR;
          if (ringPhase >= 1) ringPhase -= 1;
          motorPhase += gmfInternalBase * speedMod * INV_SR;
          if (motorPhase >= 1) motorPhase -= 1;
          commPhase += commBase * speedMod * INV_SR;
          if (commPhase >= 1) commPhase -= 1;
          compThumpPhase += (52 + 28 * compLoad) * INV_SR;
          if (compThumpPhase >= 1) compThumpPhase -= 1;

          const ringSaw = 2 * ringPhase - 1;
          const ringTri = 1 - 4 * Math.abs(ringPhase - 0.5);
          const ringMesh = softClip(ringSaw * 0.7 + ringTri * 0.45) * 0.34;
          const planetaryMesh =
            softClip(sin(TWO_PI * motorPhase) * 1.3 + sin(TWO_PI * 2 * motorPhase) * 0.35) * 0.09;
          const commBrush = sin(TWO_PI * commPhase) * 0.05;

          const stNoise = rand();
          const solenoidClick = starterClock < 0.018 ? exp(-starterClock / 0.005) * 0.85 : 0;
          const ringGrit = stNoise * ((0.2 + 0.8 * compLoad) * 0.32 + solenoidClick);

          const stInput = (ringMesh + planetaryMesh + commBrush) * (0.35 + 0.65 * compLoad) + ringGrit;
          stLp += stLpAlpha * (stInput - stLp);
          stHp = stHpAlpha * (stHp + stLp - stHpPrev);
          stHpPrev = stLp;

          const compThump = sin(TWO_PI * compThumpPhase) * compLoad * 0.14;
          starterSig = stHp + compThump;
          starterClock += INV_SR;
        } else {
          if (wasStarter) {
            starterSpinDownEnv = 1;
          }
          wasStarter = false;
          if (starterSpinDownEnv > 0.004) {
            const spinRate = 0.35 + 0.65 * starterSpinDownEnv;
            motorPhase += gmfInternalBase * spinRate * INV_SR;
            if (motorPhase >= 1) motorPhase -= 1;
            commPhase += commBase * spinRate * INV_SR;
            if (commPhase >= 1) commPhase -= 1;
            starterSig =
              (sin(TWO_PI * motorPhase) * 0.1 + sin(TWO_PI * commPhase) * 0.05) *
              starterSpinDownEnv;
            starterSpinDownEnv *= starterSpinDownDecay;
          }
        }

        const starterFireBlend = isStarter
          ? min(1, max(0, (smoothRpm - crankRpm * 1.15) / max(120, idleRpm * 0.45)))
          : 1;

        // Crank phase and cylinder firing
        crankPos += phaseStep;
        if (crankPos >= nextGap) {
          crankPos -= nextGap;
          cylCursor = cylCursor + 1 < n ? cylCursor + 1 : 0;
          nextGap =
            gaps[cylCursor] *
            cylTimeTol[cylCursor] *
            (1 + (0.004 + 0.02 * idleFactor + 0.02 * rough) * rand());

          const rotaryBrap = isRotary && idleFactor > 0.2 ? 1 + 0.16 * idleFactor * sin(TWO_PI * 3.8 * simTime) : 1;
          const lopeJitter =
            (smoothRpm < idleRpm * 1.5 ? 1 + (lopeAmt + 0.18 * coldEnv) * 0.9 * rand() : 1) *
            rotaryBrap;
          const barkBoost = !isStarter && barkEnv > 0.01 ? 1 + 0.55 * barkEnv * barkAmp : 1;
          let fireAmp =
            (isStarter
              ? starterFireBlend * 0.65
              : isAnyCut
                ? 0.15
                : 0.52 + 0.48 * smoothThr + 0.15 * smoothLoad) *
            barkBoost *
            (1 - 0.55 * decelFade) *
            pulseGainScale *
            cylGainTol[cylCursor] *
            lopeJitter *
            (1 + (0.05 + 0.12 * rough) * rand());

          if (hasMech) {
            mechPulse = (0.015 + 0.05 * rpmRatio) * (0.3 + 0.35 * (rand() + 1));
          }
          if (misfireFlag) {
            misfireFlag = 0;
            fireAmp *= 0.1;
          }

          if (banks[cylCursor]) {
            b0 += fireAmp;
            v0 += fireAmp;
            k0 += fireAmp;
          } else {
            h0 += fireAmp;
            y0 += fireAmp;
            w0 += fireAmp;
          }

          if (overrunPopChance > 0 && rand() * 0.5 + 0.5 < overrunPopChance && simTime - lastPopTime > 0.09) {
            const amp = tailGain * (0.65 + 0.45 * (rand() + 1)) * min(1.4, exhaustOpen) * min(1.3, overrunPopGain);
            spawnPop(amp, true, false);
          }
        }

        const noiseSample = rand();

        let popSigL = 0;
        let popSigR = 0;
        for (let s = 0; s < 3; s++) {
          if (popEnvs[s] > 0.001) {
            const pClock = popClocks[s];
            const instPitch = popPitches[s] * (0.45 + 0.55 * exp(-pClock / 0.014));
            popPhases[s] += instPitch * INV_SR;
            if (popPhases[s] >= 1) popPhases[s] -= 1;
            const pBright = popBrights[s];
            const pSig =
              runBiquad(popBqOffsets[s], noiseSample) * popEnvs[s] * popAmps[s] * min(1.1, pBright) +
              sin(TWO_PI * popPhases[s]) *
                exp(-pClock / popThumpDecays[s]) *
                popAmps[s] *
                max(0.25, 0.65 - 0.2 * pBright);
            const pan = popPans[s];
            popSigL += pSig * (0.6 + 0.8 * (1 - pan));
            popSigR += pSig * (0.6 + 0.8 * pan);
            popEnvs[s] *= popNoiseDecays[s];
            popClocks[s] += INV_SR;
          }
        }

        let brapSig = 0;
        if (brapEnv > 0.001 && brapClock < brapDurationSec) {
          const brapLin = 1 - brapClock / brapDurationSec;
          const pulseHz = min(160, max(48, fireHz * 0.5));
          brapPhase += pulseHz * INV_SR;
          if (brapPhase >= 1) brapPhase -= 1;
          const pulseTrain = max(0, sin(TWO_PI * brapPhase));
          const baseHz = min(190, max(62, pipeHz * 0.82)) * (0.6 + 0.4 * exp(-brapClock / 0.008));
          const thump = softClip(sin(TWO_PI * baseHz * brapClock) * (0.7 + 0.9 * pulseTrain));
          const crack = runBiquad(144, noiseSample) * (0.45 + 0.55 * pulseTrain);
          const valveScale = min(1.3, 0.45 + 0.75 * exhaustOpen);
          brapSig =
            (thump * brapLowWeight + crack * (1 - brapLowWeight * 0.5)) *
            brapLin *
            brapEnv *
            brapAmp *
            valveScale;
          brapEnv *= brapDecay;
          brapClock += INV_SR;
        } else {
          brapEnv = 0;
        }

        // Combustion pulse envelope
        h0 *= decaySlow;
        y0 *= decayFast;
        b0 *= decaySlow;
        v0 *= decayFast;
        w0 *= decayRasp;
        k0 *= decayRasp;

        const pulseL = h0 - y0;
        const pulseR = b0 - v0;

        // DC blockers
        const dcL = pulseL - dcInL + 0.997 * dcOutL;
        dcInL = pulseL;
        dcOutL = dcL;

        const dcR = pulseR - dcInR + 0.997 * dcOutR;
        dcInR = pulseR;
        dcOutR = dcR;

        // Exhaust delay lines
        let readL = tubeIdx - delayL;
        if (readL < 0) readL += TUBE_SIZE;
        tubeLpL += tubeDamp * (tubeL[readL] - tubeLpL);
        const waveL = dcL + popSigL * 0.55 + brapSig * 0.55 - tubeFeedback * tubeLpL;
        tubeL[tubeIdx] = waveL;

        let readR = tubeIdx - delayR;
        if (readR < 0) readR += TUBE_SIZE;
        tubeLpR += tubeDamp * (tubeR[readR] - tubeLpR);
        const waveR = dcR + popSigR * 0.55 + brapSig * 0.55 - tubeFeedback * tubeLpR;
        tubeR[tubeIdx] = waveR;

        tubeIdx = (tubeIdx + 1) & TUBE_MASK;

        // Exhaust filtering and soft clipping
        const bankOutL =
          softClip(
            runBiquad(
              27,
              runBiquad(
                18,
                waveL * 1.05 +
                  runBiquad(0, waveL) * pipeResonance +
                  runBiquad(9, waveL + 0.08 * raspEnv * w0 * noiseSample) * raspSatDrive
              )
            ) * satDrive
          ) * outNorm;

        const bankOutR =
          softClip(
            runBiquad(
              63,
              runBiquad(
                54,
                waveR * 1.05 +
                  runBiquad(36, waveR) * pipeResonance +
                  runBiquad(45, waveR - 0.08 * raspEnv * k0 * noiseSample) * raspSatDrive
              )
            ) * satDrive
          ) * outNorm;

        // Auxiliary sources (valvetrain, intake, forced induction, pops, shift)
        let aux = runBiquad(72, noiseSample) * intakeLevel;

        if (hasMech) {
          const r1 = res1A1 * res1Y1 + res1A2 * res1Y2 + mechPulse;
          const r2 = res2A1 * res2Y1 + res2A2 * res2Y2 + mechPulse;
          mechPulse = 0;
          res1Y2 = res1Y1;
          res1Y1 = r1;
          res2Y2 = res2Y1;
          res2Y1 = r2;
          aux += (r1 + r2 * 0.7) * 0.035 * mechEnv;
        }

        if (hasTurbo && turboGain > 0.001) {
          turboPhase += (1500 + 4000 * boost) * INV_SR;
          if (turboPhase > 1) turboPhase -= 1;
          bovEnv *= bovDecay;
          bovClock += INV_SR;
          const flutterHalf = 0.5 + 0.5 * sin(TWO_PI * 14.5 * bovClock);
          const flutter = (1 - bovFlutterDepth) + bovFlutterDepth * flutterHalf * flutterHalf;
          const tNoise = rand();
          aux +=
            (boost * (sin(TWO_PI * turboPhase) * 0.032 + runBiquad(81, tNoise) * 0.21) * 0.85 +
              runBiquad(90, tNoise) * bovEnv * flutter * 0.52) *
            turboGain;
        }

        if (hasSupercharger && turboGain > 0.001) {
          const scFundHz = max(40, (smoothRpm / 60) * 2.36 * 3);
          scPhase += scFundHz * INV_SR;
          if (scPhase >= 1) scPhase -= 1;
          const scGate = max(0, min(1, (smoothThr - 0.1) * 1.4)) * (0.25 + 0.75 * min(1, boost));
          aux +=
            (sin(TWO_PI * 2 * scPhase) * 0.5 +
              sin(TWO_PI * 3 * scPhase) * 0.32 +
              sin(TWO_PI * 4 * scPhase) * 0.18) *
            scGate *
            0.12 *
            turboGain;
        }

        smoothTireSlip += (min(1, max(0, params[5])) - smoothTireSlip) * tireSlipAlpha;
        let tireSigL = 0;
        let tireSigR = 0;
        if (smoothTireSlip > 0.002) {
          tireMod += tireModAlpha * (rand() - tireMod);
          tireAmpMod += tireAmpAlpha * (rand() - tireAmpMod);

          const scrubEnv = min(1, smoothTireSlip * 2.2) * (0.75 + 0.35 * tireAmpMod);
          const scrubL = runBiquad(162, rand()) * scrubEnv * 0.24;
          const scrubR = runBiquad(171, rand()) * scrubEnv * 0.24;

          let squealL = 0;
          let squealR = 0;
          if (smoothTireSlip > 0.08) {
            const squealNorm = (smoothTireSlip - 0.08) / 0.92;
            const squealEnv = squealNorm * squealNorm * (0.8 + 0.28 * tireAmpMod);
            const f1L = (1180 + 520 * smoothTireSlip) * (1 + 0.018 * tireMod);
            const f2L = f1L * 2.18 * (1 + 0.015 * tireAmpMod);
            const f1R = f1L * 1.024;
            const f2R = f2L * 0.978;

            tirePhase1L += f1L * INV_SR;
            if (tirePhase1L >= 1) tirePhase1L -= 1;
            tirePhase2L += f2L * INV_SR;
            if (tirePhase2L >= 1) tirePhase2L -= 1;
            tirePhase1R += f1R * INV_SR;
            if (tirePhase1R >= 1) tirePhase1R -= 1;
            tirePhase2R += f2R * INV_SR;
            if (tirePhase2R >= 1) tirePhase2R -= 1;

            const drive = 1.4 + 0.9 * smoothTireSlip;
            const toneL = softClip(
              (sin(TWO_PI * tirePhase1L) * 0.62 + sin(TWO_PI * tirePhase2L) * 0.38) * drive
            );
            const toneR = softClip(
              (sin(TWO_PI * tirePhase1R) * 0.62 + sin(TWO_PI * tirePhase2R) * 0.38) * drive
            );
            const gritL = runBiquad(198, rand());
            const gritR = runBiquad(207, rand());
            squealL = (toneL * 0.55 + gritL * 0.45) * squealEnv * 0.15;
            squealR = (toneR * 0.55 + gritR * 0.45) * squealEnv * 0.15;
          }
          tireSigL = scrubL + squealL;
          tireSigR = scrubR + squealR;
        }

        let clunkSig = 0;
        if (clunkEnv > 0.001) {
          const clunkHz = 22 + 58 * clunkEnv;
          clunkPhase += clunkHz * INV_SR;
          if (clunkPhase > 1) clunkPhase -= 1;
          clunkSig = sin(TWO_PI * clunkPhase) * clunkEnv * clunkAmp * 0.45;
          clunkEnv *= clunkDecay;
        }

        let barkSig = 0;
        if (barkEnv > 0.001) {
          const barkHz = min(210, max(58, pipeHz * 0.92));
          barkSig =
            (sin(TWO_PI * barkHz * barkClock) * exp(-barkClock / 0.085) * 0.48 +
              runBiquad(153, noiseSample) * barkEnv * 0.42) *
            barkAmp;
          barkEnv *= barkDecay;
          barkClock += INV_SR;
        }

        // Phase-locked fundamental body
        fundPhase += fireHz * INV_SR;
        if (fundPhase >= 2) fundPhase -= 2;
        const fundBody = isStarter
          ? 0
          : (1 - cutEnv) *
            (sin(TWO_PI * fundPhase) * 0.7 + sin(Math.PI * fundPhase) * 0.3) *
            (0.09 + 0.16 * smoothThr + 0.08 * smoothLoad);

        // Stereo crossfeed
        const dryL =
          bankOutL * crossMain + bankOutR * crossSide + fundBody + aux + tireSigL + popSigL * 0.45 + clunkSig + brapSig * 0.45 + starterSig + barkSig;
        const dryR =
          bankOutL * crossSide + bankOutR * crossMain + fundBody + aux + tireSigR + popSigR * 0.45 + clunkSig + brapSig * 0.45 + starterSig + barkSig;

        const lOut = runBiquad(126, runBiquad(108, dryL));
        const rOut = runBiquad(135, runBiquad(117, dryR));
        outL[i] = Number.isFinite(lOut) ? min(1.5, max(-1.5, lOut)) : 0;
        outR[i] = Number.isFinite(rOut) ? min(1.5, max(-1.5, rOut)) : 0;
      }
    }
  };
}

class EngineSynthProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'rpm', defaultValue: 800, automationRate: 'k-rate' },
      { name: 'throttle', defaultValue: 0, automationRate: 'k-rate' },
      { name: 'load', defaultValue: 0, automationRate: 'k-rate' },
      { name: 'roughness', defaultValue: 0, automationRate: 'k-rate' },
      { name: 'flags', defaultValue: 0, automationRate: 'k-rate' },
      { name: 'tireSlip', defaultValue: 0, automationRate: 'k-rate' },
      { name: 'boost', defaultValue: 0, automationRate: 'k-rate' },
      { name: 'overrunPopGain', defaultValue: 0.75, automationRate: 'k-rate' },
    ];
  }

  constructor(options) {
    super();
    this.dsp = createVoiceDsp(sampleRate, options.processorOptions);
    this.alive = true;
    this.port.onmessage = (event) => {
      const data = event.data;
      if (!data) return;
      if (data.type === 'dispose') {
        this.alive = false;
      } else if (data.type === 'pop') {
        this.dsp.triggerPop(data.intensity);
      } else if (data.type === 'shiftClunk') {
        this.dsp.triggerShiftClunk(data.intensity);
      } else if (data.type === 'upshiftBrap') {
        this.dsp.triggerUpshiftBrap(data.intensity);
      } else if (data.type === 'startupBark') {
        this.dsp.triggerStartupBark(data.intensity);
      } else if (data.type === 'misfire') {
        this.dsp.misfire();
      } else if (data.type === 'tune') {
        this.dsp.setTune(data);
      }
    };
  }

  process(_inputs, outputs, parameters) {
    const out = outputs[0];
    if (!out || out.length < 2) return this.alive;
    this.dsp.setParams(
      parameters.rpm[0],
      parameters.throttle[0],
      parameters.load[0],
      parameters.roughness[0],
      parameters.flags[0],
      parameters.tireSlip[0],
      parameters.boost[0],
      parameters.overrunPopGain[0]
    );
    this.dsp.render(out[0], out[1], out[0].length);
    return this.alive;
  }
}

registerProcessor('engine-synth-processor', EngineSynthProcessor);
`;
}
