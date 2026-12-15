import { buildWorkletSource, type EngineVoiceSpec } from './engineWorklet';

export interface AuditRenderParams {
  rpm?: number;
  throttle?: number;
  load?: number;
  roughness?: number;
  flags?: number;
  tireSlip?: number;
  boost?: number;
  overrunPopGain?: number;
}

export interface AuditProcessorInstance {
  process: (
    inputs: Float32Array[][],
    outputs: Float32Array[][],
    parameters: Record<string, Float32Array>
  ) => boolean;
  port: {
    onmessage: ((event: { data: unknown }) => void) | null;
    postMessage: (data: unknown) => void;
  };
}

export interface AuditProcessorConstructor {
  new (options: { processorOptions: EngineVoiceSpec }): AuditProcessorInstance;
}

export interface PowerSpectrum {
  freqs: Float64Array;
  magDb: Float64Array;
  power: Float64Array;
}

export interface SignalMetrics {
  rmsL: number;
  rmsR: number;
  rmsDb: number;
  peak: number;
  dcOffset: number;
  maxStepDelta: number;
  lrBalanceDb: number;
  dominantHz: number;
  spectralCentroidHz: number;
  bandWhistleDb: (fMin: number, fMax: number) => number;
  bandEnergyRatio: (fMin: number, fMax: number) => number;
}

export interface EngineAuditRow {
  engineId: string;
  crankWhistleDb: number;
  crankLowRatio: number;
  idleRmsDb: number;
  wotRmsDb: number;
  wotCentroidHz: number;
  lrBalanceDb: number;
  peak: number;
}

export function loadAuditProcessor(sampleRate = 48000): AuditProcessorConstructor {
  let registered: AuditProcessorConstructor | null = null;

  class MockAudioWorkletProcessor {
    port = {
      onmessage: null as ((event: { data: unknown }) => void) | null,
      postMessage: () => {},
    };
  }

  const factory = new Function(
    'sampleRate',
    'AudioWorkletProcessor',
    'registerProcessor',
    `${buildWorkletSource()}\n//# sourceURL=engine-worklet-audit.js`
  );

  factory(
    sampleRate,
    MockAudioWorkletProcessor,
    (_name: string, ctor: AuditProcessorConstructor) => {
      registered = ctor;
    }
  );

  if (!registered) {
    throw new Error('Failed to register EngineSynthProcessor');
  }
  return registered;
}

export function renderSignal(
  proc: AuditProcessorInstance,
  sampleCount: number,
  paramsOrFn: AuditRenderParams | ((blockIdx: number) => AuditRenderParams)
): { left: Float32Array; right: Float32Array; lastAlive: boolean } {
  const blockSize = 128;
  const blocks = Math.ceil(sampleCount / blockSize);
  const left = new Float32Array(blocks * blockSize);
  const right = new Float32Array(blocks * blockSize);
  let lastAlive = true;

  for (let b = 0; b < blocks; b++) {
    const p = typeof paramsOrFn === 'function' ? paramsOrFn(b) : paramsOrFn;
    const outL = new Float32Array(blockSize);
    const outR = new Float32Array(blockSize);
    lastAlive = proc.process([], [[outL, outR]], {
      rpm: new Float32Array([p.rpm ?? 800]),
      throttle: new Float32Array([p.throttle ?? 0]),
      load: new Float32Array([p.load ?? 0]),
      roughness: new Float32Array([p.roughness ?? 0]),
      flags: new Float32Array([p.flags ?? 0]),
      tireSlip: new Float32Array([p.tireSlip ?? 0]),
      boost: new Float32Array([p.boost ?? 0]),
      overrunPopGain: new Float32Array([p.overrunPopGain ?? 0.75]),
    });
    left.set(outL, b * blockSize);
    right.set(outR, b * blockSize);
  }

  return {
    left: left.subarray(0, sampleCount),
    right: right.subarray(0, sampleCount),
    lastAlive,
  };
}

function fftInPlace(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) {
      j ^= bit;
    }
    j ^= bit;
    if (i < j) {
      const tr = re[i];
      re[i] = re[j];
      re[j] = tr;
      const ti = im[i];
      im[i] = im[j];
      im[j] = ti;
    }
  }

  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wlenRe = Math.cos(ang);
    const wlenIm = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let wRe = 1;
      let wIm = 0;
      const half = len >> 1;
      for (let j = 0; j < half; j++) {
        const uRe = re[i + j];
        const uIm = im[i + j];
        const vRe = re[i + j + half] * wRe - im[i + j + half] * wIm;
        const vIm = re[i + j + half] * wIm + im[i + j + half] * wRe;
        re[i + j] = uRe + vRe;
        im[i + j] = uIm + vIm;
        re[i + j + half] = uRe - vRe;
        im[i + j + half] = uIm - vIm;
        const nextWRe = wRe * wlenRe - wIm * wlenIm;
        wIm = wRe * wlenIm + wIm * wlenRe;
        wRe = nextWRe;
      }
    }
  }
}

export function computePowerSpectrum(samples: Float32Array, sampleRate = 48000): PowerSpectrum {
  const N = 4096;
  const re = new Float64Array(N);
  const im = new Float64Array(N);
  const start = Math.max(0, samples.length - N);
  const count = Math.min(N, samples.length);

  for (let i = 0; i < count; i++) {
    const w = 0.5 * (1 - Math.cos((2 * Math.PI * i) / Math.max(1, count - 1)));
    re[i] = samples[start + i] * w;
  }

  fftInPlace(re, im);

  const bins = N >> 1;
  const freqs = new Float64Array(bins);
  const power = new Float64Array(bins);
  const magDb = new Float64Array(bins);
  const norm = (count * 0.5) ** 2;

  for (let k = 0; k < bins; k++) {
    freqs[k] = (k * sampleRate) / N;
    const p = (re[k] * re[k] + im[k] * im[k]) / Math.max(1e-12, norm);
    power[k] = p;
    magDb[k] = 10 * Math.log10(Math.max(1e-12, p));
  }

  return { freqs, magDb, power };
}

export function analyzeSignal(
  left: Float32Array,
  right: Float32Array,
  sampleRate = 48000
): SignalMetrics {
  const len = Math.min(left.length, right.length);
  let sumSqL = 0;
  let sumSqR = 0;
  let sumAll = 0;
  let peak = 0;
  let maxStepDelta = 0;
  const mono = new Float32Array(len);

  for (let i = 0; i < len; i++) {
    const l = left[i];
    const r = right[i];
    if (!Number.isFinite(l) || !Number.isFinite(r)) {
      throw new Error(`Non-finite sample at index ${i}: L=${l}, R=${r}`);
    }
    const m = 0.5 * (l + r);
    mono[i] = m;
    sumSqL += l * l;
    sumSqR += r * r;
    sumAll += m;
    peak = Math.max(peak, Math.abs(l), Math.abs(r));
    if (i > 0) {
      maxStepDelta = Math.max(
        maxStepDelta,
        Math.abs(l - left[i - 1]),
        Math.abs(r - right[i - 1])
      );
    }
  }

  const rmsL = Math.sqrt(sumSqL / Math.max(1, len));
  const rmsR = Math.sqrt(sumSqR / Math.max(1, len));
  const rmsAvg = Math.sqrt(0.5 * (rmsL * rmsL + rmsR * rmsR));
  const rmsDb = 20 * Math.log10(Math.max(1e-9, rmsAvg));
  const dcOffset = sumAll / Math.max(1, len);
  const lrBalanceDb = 20 * Math.log10(Math.max(1e-9, rmsL) / Math.max(1e-9, rmsR));

  const spec = computePowerSpectrum(mono, sampleRate);
  let totalPower = 0;
  let weightedFreq = 0;
  let maxBin = 0;
  let maxDb = -Infinity;

  for (let k = 1; k < spec.freqs.length; k++) {
    const f = spec.freqs[k];
    if (f < 20) continue;
    totalPower += spec.power[k];
    weightedFreq += f * spec.power[k];
    if (spec.magDb[k] > maxDb) {
      maxDb = spec.magDb[k];
      maxBin = k;
    }
  }

  const dominantHz = spec.freqs[maxBin];
  const spectralCentroidHz = totalPower > 0 ? weightedFreq / totalPower : 0;

  const bandEnergyRatio = (fMin: number, fMax: number): number => {
    if (totalPower <= 0) return 0;
    let band = 0;
    for (let k = 1; k < spec.freqs.length; k++) {
      if (spec.freqs[k] >= fMin && spec.freqs[k] <= fMax) {
        band += spec.power[k];
      }
    }
    return band / totalPower;
  };

  const bandWhistleDb = (fMin: number, fMax: number): number => {
    let maxProm = 0;
    for (let k = 1; k < spec.freqs.length; k++) {
      if (spec.freqs[k] < fMin || spec.freqs[k] > fMax) continue;
      const neighbors: number[] = [];
      const lo = Math.max(1, k - 18);
      const hi = Math.min(spec.freqs.length - 1, k + 18);
      for (let j = lo; j <= hi; j++) {
        if (Math.abs(j - k) <= 3) continue;
        neighbors.push(spec.magDb[j]);
      }
      if (neighbors.length === 0) continue;
      neighbors.sort((a, b) => a - b);
      const localFloor = neighbors[Math.floor(neighbors.length * 0.5)];
      const prom = spec.magDb[k] - localFloor;
      if (prom > maxProm) maxProm = prom;
    }
    return maxProm;
  };

  return {
    rmsL,
    rmsR,
    rmsDb,
    peak,
    dcOffset,
    maxStepDelta,
    lrBalanceDb,
    dominantHz,
    spectralCentroidHz,
    bandWhistleDb,
    bandEnergyRatio,
  };
}

export function formatAuditSummary(rows: EngineAuditRow[]): string {
  const header =
    'Engine          | CrankWhistle | CrankLow% | IdleRMS  | WotRMS   | WotCent  | L/R dB | Peak';
  const sep =
    '----------------+--------------+-----------+----------+----------+----------+--------+------';
  const lines = rows.map((r) =>
    [
      r.engineId.padEnd(15),
      `${r.crankWhistleDb.toFixed(1)} dB`.padStart(12),
      `${(r.crankLowRatio * 100).toFixed(1)}%`.padStart(9),
      `${r.idleRmsDb.toFixed(1)} dB`.padStart(8),
      `${r.wotRmsDb.toFixed(1)} dB`.padStart(8),
      `${Math.round(r.wotCentroidHz)} Hz`.padStart(8),
      `${r.lrBalanceDb >= 0 ? '+' : ''}${r.lrBalanceDb.toFixed(2)}`.padStart(6),
      r.peak.toFixed(2).padStart(4),
    ].join(' | ')
  );
  return [header, sep, ...lines].join('\n');
}
