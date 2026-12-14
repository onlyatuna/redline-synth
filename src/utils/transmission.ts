import type { EngineConfig } from '../data/engines';
import { calculateEngineTorque } from './engineUtils';

export type DriveMode = 'comfort' | 'sport' | 'race';

export interface DriveModeProfile {
  label: string;
  throttleRiseRate: number;
  throttleDecayRate: number;
  upshiftDurationSec: number;
  downshiftDurationSec: number;
  ignitionCutSec: number;
  upshiftCooldownSec: number;
  downshiftCooldownSec: number;
  autoBlipEnabled: boolean;
  minUpshiftRatio: number;
  maxUpshiftRatio: number;
  minDownshiftRatio: number;
  kickdownDownshiftRatio: number;
  maxDownshiftProjectedRatio: number;
  upshiftBrapMinThrottle: number;
  limiterStyle: 'soft' | 'hard';
  limiterCutPeriodSec: number;
  overrunPopGain: number;
  brakeDownshiftBoost: number;
}

export const DRIVE_MODES: Record<DriveMode, DriveModeProfile> = {
  comfort: {
    label: 'COMFORT',
    throttleRiseRate: 2.2,
    throttleDecayRate: 2.6,
    upshiftDurationSec: 0.22,
    downshiftDurationSec: 0.25,
    ignitionCutSec: 0,
    upshiftCooldownSec: 0.9,
    downshiftCooldownSec: 0.75,
    autoBlipEnabled: false,
    minUpshiftRatio: 0.32,
    maxUpshiftRatio: 0.88,
    minDownshiftRatio: 0.19,
    kickdownDownshiftRatio: 0.45,
    maxDownshiftProjectedRatio: 0.76,
    upshiftBrapMinThrottle: 1.1,
    limiterStyle: 'soft',
    limiterCutPeriodSec: 0,
    overrunPopGain: 0,
    brakeDownshiftBoost: 0.06,
  },
  sport: {
    label: 'SPORT',
    throttleRiseRate: 3.6,
    throttleDecayRate: 3.4,
    upshiftDurationSec: 0.11,
    downshiftDurationSec: 0.13,
    ignitionCutSec: 0.055,
    upshiftCooldownSec: 0.55,
    downshiftCooldownSec: 0.45,
    autoBlipEnabled: true,
    minUpshiftRatio: 0.48,
    maxUpshiftRatio: 0.95,
    minDownshiftRatio: 0.28,
    kickdownDownshiftRatio: 0.62,
    maxDownshiftProjectedRatio: 0.84,
    upshiftBrapMinThrottle: 0.5,
    limiterStyle: 'hard',
    limiterCutPeriodSec: 0.062,
    overrunPopGain: 0.75,
    brakeDownshiftBoost: 0.18,
  },
  race: {
    label: 'RACE',
    throttleRiseRate: 5.5,
    throttleDecayRate: 4.2,
    upshiftDurationSec: 0.065,
    downshiftDurationSec: 0.085,
    ignitionCutSec: 0.045,
    upshiftCooldownSec: 0.35,
    downshiftCooldownSec: 0.28,
    autoBlipEnabled: true,
    minUpshiftRatio: 0.68,
    maxUpshiftRatio: 0.97,
    minDownshiftRatio: 0.4,
    kickdownDownshiftRatio: 0.74,
    maxDownshiftProjectedRatio: 0.9,
    upshiftBrapMinThrottle: 0.3,
    limiterStyle: 'hard',
    limiterCutPeriodSec: 0.048,
    overrunPopGain: 1.35,
    brakeDownshiftBoost: 0.26,
  },
};

export function computeOptimalWotUpshiftRpm(
  engine: EngineConfig,
  currentGear: string,
  nextGear: string,
  maxRatio: number
): number {
  const currRatio = engine.gears[currentGear];
  const nextRatio = engine.gears[nextGear];
  const maxRpm = engine.redline * maxRatio;
  if (!currRatio || !nextRatio || nextRatio >= currRatio) {
    return maxRpm;
  }

  const startRpm = Math.max(engine.idle + 500, engine.redline * 0.7);
  for (let rpm = startRpm; rpm <= maxRpm; rpm += 100) {
    const currEngineTorque = calculateEngineTorque(engine.id, rpm, engine, 1.0, true, false);
    const nextRpm = rpm * (nextRatio / currRatio);
    const nextEngineTorque = calculateEngineTorque(engine.id, nextRpm, engine, 1.0, true, false);

    const currWheelTorque = currEngineTorque * currRatio;
    const nextWheelTorque = nextEngineTorque * nextRatio;
    if (nextWheelTorque > currWheelTorque) {
      return rpm;
    }
  }
  return maxRpm;
}

function computeOverdriveCruiseFactor(
  gearRatio: number | undefined,
  finalDrive: number
): number {
  if (gearRatio === undefined) return 0;
  const odDepth = Math.max(0, Math.min(1, (0.85 - gearRatio) / 0.35));
  const tallDepth = Math.max(0, Math.min(1, (3.2 - gearRatio * finalDrive) / 1.5));
  return Math.min(1, odDepth * 0.65 + tallDepth * 0.55);
}

export function getShiftThresholds(
  engine: EngineConfig,
  throttle: number,
  mode: DriveMode,
  currentGear: string,
  nextGear?: string,
  brake = 0
): { upshiftRpm: number; downshiftRpm: number } {
  const profile = DRIVE_MODES[mode];
  const tps = Math.max(0, Math.min(1, throttle));
  const clampedBrake = Math.max(0, Math.min(1, brake));

  const modeCruiseWeight = mode === 'comfort' ? 1.0 : mode === 'sport' ? 0.75 : 0;
  const cruiseWeight =
    modeCruiseWeight *
    Math.max(0, 1 - tps / 0.65) *
    Math.max(0, 1 - clampedBrake / 0.2);

  const currRatio = engine.gears[currentGear];
  const nextRatio = nextGear ? engine.gears[nextGear] : undefined;
  const upOdFactor = computeOverdriveCruiseFactor(nextRatio, engine.finalDrive);
  const dnOdFactor = computeOverdriveCruiseFactor(currRatio, engine.finalDrive);

  // Non-linear TPS curve for upshift schedule
  const tpsCurve = Math.pow(tps, 0.85);
  let upshiftRatio =
    profile.minUpshiftRatio + (profile.maxUpshiftRatio - profile.minUpshiftRatio) * tpsCurve;
  upshiftRatio *= 1 - 0.45 * upOdFactor * cruiseWeight;

  let upshiftRpm = engine.redline * upshiftRatio;

  if (tps > 0.85 && nextGear && engine.gears[currentGear] && engine.gears[nextGear]) {
    const wotOptimal = computeOptimalWotUpshiftRpm(
      engine,
      currentGear,
      nextGear,
      profile.maxUpshiftRatio
    );
    const blend = (tps - 0.85) / 0.15;
    upshiftRpm = upshiftRpm + (wotOptimal - upshiftRpm) * blend;
  }

  const kickdownCurve = Math.pow(tps, 1.35);
  const brakeBoost = clampedBrake * profile.brakeDownshiftBoost;
  let downshiftRatio =
    profile.minDownshiftRatio +
    (profile.kickdownDownshiftRatio - profile.minDownshiftRatio) * kickdownCurve +
    brakeBoost;
  downshiftRatio *= 1 - 0.32 * dnOdFactor * cruiseWeight;
  let downshiftRpm = Math.max(engine.idle + 350, engine.redline * downshiftRatio);

  // Cap 2->1 downshift RPM unless kicking down
  if (currentGear === '2' && tps < 0.75) {
    const cap21 = Math.max(engine.idle + 450, engine.redline * (mode === 'race' ? 0.28 : 0.22));
    downshiftRpm = Math.min(downshiftRpm, cap21);
  }

  // Gear-aware hysteresis band to prevent shift hunting
  const stepRatio =
    nextGear && engine.gears[currentGear] && engine.gears[nextGear]
      ? engine.gears[currentGear] / engine.gears[nextGear]
      : 1.25;
  const minHysteresis = Math.max(1.22, stepRatio * 1.06);
  upshiftRpm = Math.min(
    engine.redline * profile.maxUpshiftRatio,
    Math.max(upshiftRpm, downshiftRpm * minHysteresis)
  );

  return { upshiftRpm, downshiftRpm };
}

export function computeClosedLoopBlipThrottle(
  currentRpm: number,
  targetRpm: number,
  redline: number
): number {
  const deficit = targetRpm - currentRpm;
  if (deficit <= 80) return 0;
  return Math.min(1, Math.max(0.12, (deficit / (redline * 0.22)) * 0.85 + 0.12));
}

export function mapThrottleResponse(rawThrottle: number, mode: DriveMode): number {
  const x = Math.max(0, Math.min(1, rawThrottle));
  if (mode === 'comfort') {
    return Math.pow(x, 1.55);
  }
  if (mode === 'race') {
    return 1 - Math.pow(1 - x, 2.2);
  }
  return x * 0.6 + (1 - Math.pow(1 - x, 2)) * 0.4;
}
