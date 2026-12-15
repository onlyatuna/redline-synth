import type { EngineConfig } from '../data/engines';

export function interpolateTorqueCurve(curve: [number, number][], rpm: number): number {
  if (!curve || curve.length === 0) return 0;
  if (rpm <= curve[0][0]) {
    const ratio = Math.max(0, rpm / Math.max(1, curve[0][0]));
    return curve[0][1] * (0.45 + 0.55 * ratio);
  }
  const lastIdx = curve.length - 1;
  if (rpm >= curve[lastIdx][0]) {
    const over = rpm - curve[lastIdx][0];
    const taper = Math.max(0.55, 1 - (over / 1000) * 0.45);
    return curve[lastIdx][1] * taper;
  }

  for (let i = 0; i < lastIdx; i++) {
    const [r0, t0] = curve[i];
    const [r1, t1] = curve[i + 1];
    if (rpm >= r0 && rpm <= r1) {
      const alpha = (rpm - r0) / Math.max(1, r1 - r0);
      return t0 + (t1 - t0) * alpha;
    }
  }
  return curve[lastIdx][1];
}

export function calculateEngineTorque(
  _engineType: string,
  currentRpm: number,
  engine: Pick<EngineConfig, 'peakTorqueNm' | 'redline' | 'idle' | 'idleGain' | 'torqueCurve'>,
  throttle: number,
  isStarted: boolean,
  isNeutral: boolean = false
): number {
  const safeRpm = Math.max(0, currentRpm);
  const rpmRatio = safeRpm / engine.redline;

  const wotTorque = interpolateTorqueCurve(engine.torqueCurve, safeRpm);
  let netCombustionTorque = isStarted ? wotTorque * throttle : 0;

  // Low-RPM lugging torque reduction
  const luggingThreshold = engine.idle + 300;
  if (isStarted && safeRpm < luggingThreshold && throttle > 0.65) {
    const minLug = engine.peakTorqueNm > 450 ? 0.85 : engine.peakTorqueNm < 200 ? 0.88 : 0.76;
    const lugFactor = Math.max(minLug, 1.0 - (luggingThreshold - safeRpm) / 400);
    netCombustionTorque *= lugFactor;
  }

  // Soft and hard rev limiter
  const softLimitRange = 80;
  let softLimitFactor = 1.0;
  if (!isNeutral && safeRpm > engine.redline - softLimitRange) {
    softLimitFactor = Math.max(
      0.65,
      1.0 - (safeRpm - (engine.redline - softLimitRange)) / softLimitRange
    );
  }
  const hardCut = safeRpm > engine.redline + 150 ? 0 : 1;

  // Idle air control torque below target idle
  let idleCorrectionTorque = 0;
  if (isStarted && safeRpm < engine.idle) {
    const gain = engine.idleGain || 0.1;
    const error = (engine.idle - safeRpm) / engine.idle;
    idleCorrectionTorque = engine.peakTorqueNm * gain * error * 1.4;
  }

  // Motoring drag scales with closed throttle (WOT LUT already represents net crank torque)
  const closedThrottle = Math.max(0, 1 - throttle);
  const friction =
    rpmRatio * engine.peakTorqueNm * 0.028 + Math.pow(rpmRatio, 2.2) * engine.peakTorqueNm * 0.08;
  const pumpingLoss =
    Math.pow(rpmRatio, 2.5) * engine.peakTorqueNm * 0.32 + engine.peakTorqueNm * 0.015 + 4;
  const motoringDrag = (friction + pumpingLoss) * (isStarted ? closedThrottle : 1.0);

  return (
    netCombustionTorque * softLimitFactor * hardCut +
    idleCorrectionTorque -
    motoringDrag
  );
}

export function calculateHorsepower(torqueNm: number, rpm: number): number {
  return Math.max(0, (torqueNm * rpm) / 7127);
}

export function calculateMetricPs(torqueNm: number, rpm: number): number {
  return Math.max(0, (torqueNm * rpm) / 7023.5);
}

export function getCrankProfile(
  engine: Pick<EngineConfig, 'id' | 'layout' | 'displacementCc' | 'cylinders'>
): { crankRpm: number; crankDurationSec: number } {
  if (engine.layout === 'rotary') return { crankRpm: 310, crankDurationSec: 1.0 };
  if (engine.id === 'V4') return { crankRpm: 320, crankDurationSec: 0.55 };
  if (engine.displacementCc >= 6000 && engine.cylinders === 8) {
    return { crankRpm: 185, crankDurationSec: 0.85 };
  }
  if (engine.cylinders >= 10) return { crankRpm: 225, crankDurationSec: 0.8 };
  if (engine.id === 'V8-FlatPlane') return { crankRpm: 240, crankDurationSec: 0.65 };
  return { crankRpm: 215, crankDurationSec: 0.72 };
}

export interface EgtProfile {
  idleC: number;
  loadSpanC: number;
  rpmSpanC: number;
  boostSpanC: number;
  heatRate: number;
  dfcoCoolRate: number;
  offCoolRate: number;
  warnC: number;
  dangerC: number;
}

export function getEgtProfile(
  engine: Pick<EngineConfig, 'id' | 'layout' | 'turbo' | 'supercharged'>
): EgtProfile {
  if (engine.layout === 'rotary') {
    return {
      idleC: 460,
      loadSpanC: 380,
      rpmSpanC: 180,
      boostSpanC: 0,
      heatRate: 0.45,
      dfcoCoolRate: 0.35,
      offCoolRate: 0.025,
      warnC: 880,
      dangerC: 980,
    };
  }
  if (engine.turbo) {
    return {
      idleC: 380,
      loadSpanC: 360,
      rpmSpanC: 130,
      boostSpanC: 110,
      heatRate: 0.35,
      dfcoCoolRate: 0.28,
      offCoolRate: 0.02,
      warnC: 850,
      dangerC: 930,
    };
  }
  if (engine.supercharged) {
    return {
      idleC: 370,
      loadSpanC: 350,
      rpmSpanC: 130,
      boostSpanC: 70,
      heatRate: 0.32,
      dfcoCoolRate: 0.28,
      offCoolRate: 0.02,
      warnC: 820,
      dangerC: 900,
    };
  }
  if (engine.id === 'V4') {
    return {
      idleC: 360,
      loadSpanC: 370,
      rpmSpanC: 190,
      boostSpanC: 0,
      heatRate: 0.5,
      dfcoCoolRate: 0.4,
      offCoolRate: 0.03,
      warnC: 840,
      dangerC: 920,
    };
  }
  return {
    idleC: 340,
    loadSpanC: 370,
    rpmSpanC: 170,
    boostSpanC: 0,
    heatRate: 0.32,
    dfcoCoolRate: 0.28,
    offCoolRate: 0.02,
    warnC: 820,
    dangerC: 900,
  };
}

export function getEgtStatus(
  tempC: number,
  engine?: Pick<EngineConfig, 'id' | 'layout' | 'turbo' | 'supercharged'>
): 'normal' | 'warn' | 'danger' {
  const warnC = engine ? getEgtProfile(engine).warnC : 820;
  const dangerC = engine ? getEgtProfile(engine).dangerC : 900;
  if (tempC >= dangerC) return 'danger';
  if (tempC >= warnC) return 'warn';
  return 'normal';
}
