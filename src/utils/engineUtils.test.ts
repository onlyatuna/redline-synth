import { describe, it, expect } from 'vitest';
import {
  interpolateTorqueCurve,
  calculateEngineTorque,
  calculateHorsepower,
  getEgtProfile,
  getEgtStatus,
} from './engineUtils';
import { ENGINES } from '../data/engines';

describe('interpolateTorqueCurve', () => {
  const sampleCurve: [number, number][] = [
    [1000, 100],
    [3000, 300],
    [6000, 240],
  ];

  it('returns 0 for an empty curve', () => {
    expect(interpolateTorqueCurve([], 2000)).toBe(0);
  });

  it('scales smoothly below the first RPM point', () => {
    expect(interpolateTorqueCurve(sampleCurve, 0)).toBeCloseTo(45, 5);
    expect(interpolateTorqueCurve(sampleCurve, 500)).toBeCloseTo(72.5, 5);
    expect(interpolateTorqueCurve(sampleCurve, 1000)).toBeCloseTo(100, 5);
  });

  it('interpolates linearly between curve points', () => {
    expect(interpolateTorqueCurve(sampleCurve, 2000)).toBeCloseTo(200, 5);
    expect(interpolateTorqueCurve(sampleCurve, 4500)).toBeCloseTo(270, 5);
  });

  it('tapers torque above the last RPM point with a 0.55 floor', () => {
    expect(interpolateTorqueCurve(sampleCurve, 6500)).toBeCloseTo(240 * 0.775, 5);
    expect(interpolateTorqueCurve(sampleCurve, 9000)).toBeCloseTo(240 * 0.55, 5);
  });
});

describe('calculateEngineTorque', () => {
  const engine = ENGINES['V8-CrossPlane'];

  it('produces negative motoring drag when engine is stopped', () => {
    const torque = calculateEngineTorque(engine.id, 3000, engine, 1.0, false, false);
    expect(torque).toBeLessThan(0);
  });

  it('applies idle air control recovery torque below idle when started', () => {
    const torque = calculateEngineTorque(engine.id, engine.idle * 0.5, engine, 0, true, true);
    expect(torque).toBeGreaterThan(0);
  });

  it('matches WOT torque curve closely at mid-range RPM', () => {
    const [midRpm, expectedTorque] = engine.torqueCurve[Math.floor(engine.torqueCurve.length / 2)];
    const torque = calculateEngineTorque(engine.id, midRpm, engine, 1.0, true, false);
    expect(torque).toBeCloseTo(expectedTorque, 1);
  });

  it('cuts combustion torque above redline + 150 RPM', () => {
    const torque = calculateEngineTorque(engine.id, engine.redline + 200, engine, 1.0, true, false);
    expect(torque).toBe(0);
  });
});

describe('calculateHorsepower', () => {
  it('computes PS/HP from Nm and RPM and clamps negative values to 0', () => {
    expect(calculateHorsepower(400, 7127)).toBeCloseTo(400, 5);
    expect(calculateHorsepower(-50, 3000)).toBe(0);
  });
});

describe('EGT profile and status', () => {
  it('orders base idle EGT by rotary > turbo > NA', () => {
    const rotary = getEgtProfile(ENGINES['Rotary-4']);
    const turbo = getEgtProfile(ENGINES['Inline-3']);
    const na = getEgtProfile(ENGINES['Inline-6']);
    expect(rotary.idleC).toBeGreaterThan(turbo.idleC);
    expect(turbo.idleC).toBeGreaterThan(na.idleC);
  });

  it('treats 550C as normal and scales warn/danger by engine type', () => {
    expect(getEgtStatus(550, ENGINES['V8-CrossPlane'])).toBe('normal');
    expect(getEgtStatus(900, ENGINES['V8-CrossPlane'])).toBe('danger');
    expect(getEgtStatus(900, ENGINES['Rotary-4'])).toBe('warn');
    expect(getEgtStatus(990, ENGINES['Rotary-4'])).toBe('danger');
  });
});
