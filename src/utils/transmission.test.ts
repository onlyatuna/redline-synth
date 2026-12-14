import { describe, it, expect } from 'vitest';
import { ENGINES } from '../data/engines';
import {
  DRIVE_MODES,
  computeOptimalWotUpshiftRpm,
  getShiftThresholds,
  computeClosedLoopBlipThrottle,
  mapThrottleResponse,
  type DriveMode,
} from './transmission';

const MODES: DriveMode[] = ['comfort', 'sport', 'race'];

describe('getShiftThresholds', () => {
  it('maintains upshiftRpm > downshiftRpm hysteresis for every engine and drive mode', () => {
    for (const engine of Object.values(ENGINES)) {
      const gearNames = Object.keys(engine.gears);
      for (const mode of MODES) {
        for (let i = 0; i < gearNames.length; i++) {
          const curr = gearNames[i];
          const next = gearNames[i + 1];
          for (const tps of [0, 0.25, 0.6, 1.0]) {
            const { upshiftRpm, downshiftRpm } = getShiftThresholds(
              engine,
              tps,
              mode,
              curr,
              next,
              0
            );
            expect(upshiftRpm).toBeGreaterThan(downshiftRpm);
            expect(upshiftRpm).toBeLessThanOrEqual(engine.redline * DRIVE_MODES[mode].maxUpshiftRatio + 1e-6);
          }
        }
      }
    }
  });

  it('raises downshift RPM under braking', () => {
    const engine = ENGINES['V8-CrossPlane'];
    const coast = getShiftThresholds(engine, 0, 'sport', '4', '5', 0);
    const braking = getShiftThresholds(engine, 0, 'sport', '4', '5', 0.9);
    expect(braking.downshiftRpm).toBeGreaterThan(coast.downshiftRpm);
  });

  it('caps 2 -> 1 downshift RPM when throttle is below kickdown threshold', () => {
    const engine = ENGINES['V8-CrossPlane'];
    const { downshiftRpm } = getShiftThresholds(engine, 0.2, 'sport', '2', '3', 1.0);
    const cap21 = Math.max(engine.idle + 450, engine.redline * 0.22);
    expect(downshiftRpm).toBeLessThanOrEqual(cap21 + 1e-6);
  });

  it('lowers overdrive cruise upshift RPM in comfort without affecting race WOT', () => {
    const c7 = ENGINES['V8-CrossPlane'];
    const chiron = ENGINES['W-Engine'];

    const c7Cruise = getShiftThresholds(c7, 0.12, 'comfort', '6', '7', 0);
    expect(c7Cruise.upshiftRpm).toBeLessThan(1900);
    expect(c7Cruise.upshiftRpm).toBeGreaterThan(c7Cruise.downshiftRpm * 1.22);

    const chironCruise = getShiftThresholds(chiron, 0.12, 'comfort', '6', '7', 0);
    expect(chironCruise.upshiftRpm).toBeLessThan(1900);
    expect(chironCruise.upshiftRpm).toBeGreaterThan(chironCruise.downshiftRpm * 1.22);

    const c7RaceWot = getShiftThresholds(c7, 1.0, 'race', '6', '7', 0);
    expect(c7RaceWot.upshiftRpm).toBeGreaterThan(c7.redline * 0.85);
  });
});

describe('computeOptimalWotUpshiftRpm', () => {
  it('returns an RPM within [idle + 500, redline * maxRatio]', () => {
    const engine = ENGINES['Inline-6'];
    const maxRatio = DRIVE_MODES.race.maxUpshiftRatio;
    const opt = computeOptimalWotUpshiftRpm(engine, '1', '2', maxRatio);
    expect(opt).toBeGreaterThanOrEqual(engine.idle + 500);
    expect(opt).toBeLessThanOrEqual(engine.redline * maxRatio);
  });
});

describe('computeClosedLoopBlipThrottle', () => {
  it('returns 0 when RPM deficit is <= 80 and scales monotonically up to 1', () => {
    expect(computeClosedLoopBlipThrottle(3000, 3050, 7000)).toBe(0);
    const low = computeClosedLoopBlipThrottle(3000, 3400, 7000);
    const high = computeClosedLoopBlipThrottle(3000, 5000, 7000);
    expect(low).toBeGreaterThan(0);
    expect(high).toBeGreaterThan(low);
    expect(high).toBeLessThanOrEqual(1);
  });
});

describe('mapThrottleResponse', () => {
  it('maps [0, 1] monotonically with comfort < sport < race at 50% pedal', () => {
    expect(mapThrottleResponse(0, 'comfort')).toBe(0);
    expect(mapThrottleResponse(1, 'race')).toBe(1);
    const c = mapThrottleResponse(0.5, 'comfort');
    const s = mapThrottleResponse(0.5, 'sport');
    const r = mapThrottleResponse(0.5, 'race');
    expect(c).toBeLessThan(s);
    expect(s).toBeLessThan(r);
  });
});
