import { describe, it, expect } from 'vitest';
import { VehicleSimulation } from './VehicleSimulation';
import { ENGINES } from '../data/engines';

const IDLE_INPUT = {
  keyThrottle: false,
  keyBrake: false,
  keyClutch: false,
  mouseThrottleActive: false,
  mouseBrakeActive: false,
  mouseClutchActive: false,
};

function stepSeconds(
  sim: VehicleSimulation,
  seconds: number,
  input = IDLE_INPUT,
  dt = 1 / 60
) {
  const steps = Math.round(seconds / dt);
  let lastResult = sim.step(dt, 0, input);
  let barkCount = lastResult.events.startupBark !== undefined ? 1 : 0;
  let stalled = Boolean(lastResult.events.stalled);

  for (let i = 1; i < steps; i++) {
    lastResult = sim.step(dt, i * dt * 1000, input);
    if (lastResult.events.startupBark !== undefined) barkCount++;
    if (lastResult.events.stalled) stalled = true;
  }
  return { lastResult, barkCount, stalled };
}

describe('VehicleSimulation', () => {
  it('runs 3-stage cold-start sequence (CRANKING -> startupBark -> COLD START -> RUNNING)', () => {
    const sim = new VehicleSimulation();
    expect(sim.getIgnitionStage()).toBe('OFF');

    sim.startEngine();
    expect(sim.getIgnitionStage()).toBe('CRANKING');

    const afterCrank = stepSeconds(sim, 1.15);
    expect(afterCrank.barkCount).toBe(1);
    expect(afterCrank.lastResult.telemetry.ignitionStage).toBe('COLD START');

    const afterWarmup = stepSeconds(sim, 26.0);
    expect(afterWarmup.lastResult.telemetry.ignitionStage).toBe('RUNNING');
  });

  it('holds 2-step Launch Control in 1st gear and accelerates when brake is released', () => {
    const sim = new VehicleSimulation();
    sim.switchEngine('Inline-3'); // turbo engine
    sim.driveMode = 'sport';
    sim.startEngine();
    stepSeconds(sim, 1.0);

    sim.shiftTo('1');
    const launchRes = stepSeconds(sim, 1.2, {
      ...IDLE_INPUT,
      keyThrottle: true,
      keyBrake: true,
    });
    expect(launchRes.lastResult.telemetry.isLaunchControl).toBe(true);
    expect(launchRes.lastResult.telemetry.boostBar).toBeGreaterThan(0.5);

    const launchRpm =
      ENGINES['Inline-3'].launchRpm ?? ENGINES['Inline-3'].redline * 0.45;
    expect(launchRes.lastResult.telemetry.rpm).toBeGreaterThan(launchRpm - 400);
    expect(launchRes.lastResult.telemetry.rpm).toBeLessThan(launchRpm + 300);

    const accelRes = stepSeconds(sim, 2.0, {
      ...IDLE_INPUT,
      keyThrottle: true,
      keyBrake: false,
    });
    expect(accelRes.lastResult.telemetry.speedKmh).toBeGreaterThan(40);
  });

  it('automatically shifts from N to 1 and upshifts under WOT, then downshifts under braking', () => {
    const sim = new VehicleSimulation();
    sim.driveMode = 'race';
    sim.startEngine();
    stepSeconds(sim, 1.0);

    const wot = stepSeconds(sim, 4.5, { ...IDLE_INPUT, keyThrottle: true });
    expect(Number(wot.lastResult.telemetry.gear)).toBeGreaterThanOrEqual(2);
    expect(wot.lastResult.telemetry.speedKmh).toBeGreaterThan(80);

    const peakGear = Number(wot.lastResult.telemetry.gear);
    const braking = stepSeconds(sim, 4.5, { ...IDLE_INPUT, keyBrake: true });
    expect(Number(braking.lastResult.telemetry.gear)).toBeLessThan(peakGear);
  });

  it('clamps out-of-range gear and resets speed when switching engines', () => {
    const sim = new VehicleSimulation();
    sim.switchEngine('W-Engine'); // 7 gears
    sim.shiftTo('7');
    expect(sim.gear).toBe('7');

    const t = sim.switchEngine('V8-Supercharged'); // 6 gears
    expect(t.gear).toBe('6');
    expect(t.speedKmh).toBe(0);
  });

  it('stalls when clutch is dumped at low RPM in high gear', () => {
    const sim = new VehicleSimulation();
    sim.autoTransmission = false;
    sim.autoClutch = false;
    sim.startEngine();
    stepSeconds(sim, 1.0);

    sim.shiftTo('6');
    const res = stepSeconds(sim, 1.0, IDLE_INPUT);
    expect(res.stalled).toBe(true);
    expect(sim.isStarted).toBe(false);
    expect(sim.isIgnitionOn).toBe(true);
    expect(sim.getIgnitionStage()).toBe('IGN ON');
  });

  it('runs ignition-on gauge sweep before engine start and returns to OFF on turnIgnitionOff', () => {
    const sim = new VehicleSimulation();
    expect(sim.getIgnitionStage()).toBe('OFF');
    expect(sim.getTelemetry().gaugeSweep).toBe(0);

    sim.turnIgnitionOn();
    expect(sim.getIgnitionStage()).toBe('IGN ON');
    expect(sim.isStarted).toBe(false);

    const midSweep = stepSeconds(sim, 0.5);
    expect(midSweep.lastResult.telemetry.gaugeSweep).toBeGreaterThan(0.8);

    const afterSweep = stepSeconds(sim, 0.65);
    expect(afterSweep.lastResult.telemetry.gaugeSweep).toBe(0);
    expect(afterSweep.lastResult.telemetry.ignitionStage).toBe('IGN ON');

    sim.startEngine();
    expect(sim.getIgnitionStage()).toBe('CRANKING');
    stepSeconds(sim, 1.15);
    expect(sim.getIgnitionStage()).toBe('COLD START');

    sim.turnIgnitionOff();
    expect(sim.getIgnitionStage()).toBe('OFF');
    expect(sim.isIgnitionOn).toBe(false);
    expect(sim.isStarted).toBe(false);
  });

  it('builds supercharger boost under throttle and drops off throttle for V8-Supercharged', () => {
    const sim = new VehicleSimulation();
    sim.switchEngine('V8-Supercharged');
    sim.startEngine();
    stepSeconds(sim, 1.0);

    const onThrottle = stepSeconds(sim, 1.0, { ...IDLE_INPUT, keyThrottle: true });
    expect(onThrottle.lastResult.telemetry.boostBar).toBeGreaterThan(0.3);

    const offThrottle = stepSeconds(sim, 0.8, IDLE_INPUT);
    expect(offThrottle.lastResult.telemetry.boostBar).toBeLessThan(0.1);
  });

  it('clears mid-crank and mid-shift timers when switching engines', () => {
    const sim = new VehicleSimulation();
    sim.autoTransmission = false;
    sim.startEngine();
    expect(sim.getIgnitionStage()).toBe('CRANKING');

    sim.shiftTo('1'); // starts shiftTimer
    const t = sim.switchEngine('V10');
    expect(t.ignitionStage).toBe('RUNNING');
    expect(t.rpm).toBe(ENGINES['V10'].idle);
    expect(sim.shiftTo('2')?.gear).toBe('2');
  });

  it('couples idle RPM to engine temperature and skips cold start on warm restart', () => {
    const sim = new VehicleSimulation();
    sim.driveMode = 'comfort';
    const baseIdle = ENGINES[sim.engineId].idle;

    sim.startEngine();
    stepSeconds(sim, 1.15);
    const coldIdle = stepSeconds(sim, 0.6).lastResult.telemetry;
    expect(coldIdle.engineTempC).toBeLessThan(45);
    expect(coldIdle.rpm).toBeGreaterThan(baseIdle + 150);

    const warmed = stepSeconds(sim, 26.0).lastResult.telemetry;
    expect(warmed.engineTempC).toBeGreaterThanOrEqual(78);
    expect(warmed.ignitionStage).toBe('RUNNING');
    expect(warmed.rpm).toBeLessThan(baseIdle + 65);

    sim.driveMode = 'race';
    const raceWarm = stepSeconds(sim, 1.5).lastResult.telemetry;
    expect(raceWarm.rpm).toBeGreaterThan(warmed.rpm + 40);

    sim.stopEngine();
    sim.startEngine();
    const warmRestart = stepSeconds(sim, 0.85).lastResult.telemetry;
    expect(warmRestart.ignitionStage).toBe('RUNNING');
  });

  it('activates TCS cut when traction limit is exceeded and allows wheelspin with TCS off', () => {
    const runFirstGearWot = (tcsEnabled: boolean) => {
      const sim = new VehicleSimulation();
      sim.switchEngine('W-Engine');
      sim.autoTransmission = false;
      sim.tcsEnabled = tcsEnabled;
      sim.startEngine();
      stepSeconds(sim, 0.85);
      sim.shiftTo('1');

      let sawTcsActive = false;
      let sawThrottleDip = false;
      let maxTireSlip = 0;
      let nowMs = 1000;
      for (let i = 0; i < 36; i++) {
        nowMs += 1000 / 60;
        sim.step(1 / 60, nowMs, { ...IDLE_INPUT, keyThrottle: true, keyBrake: true });
      }
      for (let i = 0; i < 180; i++) {
        nowMs += 1000 / 60;
        const step = sim.step(1 / 60, nowMs, { ...IDLE_INPUT, keyThrottle: true });
        if (step.telemetry.isTcsActive) sawTcsActive = true;
        if (step.telemetry.isTcsActive && step.audio.throttle < 0.85) sawThrottleDip = true;
        maxTireSlip = Math.max(maxTireSlip, step.audio.tireSlip ?? 0);
      }
      return { sawTcsActive, sawThrottleDip, maxTireSlip };
    };

    const tcsOn = runFirstGearWot(true);
    expect(tcsOn.sawTcsActive).toBe(true);
    expect(tcsOn.sawThrottleDip).toBe(true);
    expect(tcsOn.maxTireSlip).toBe(0);

    const tcsOff = runFirstGearWot(false);
    expect(tcsOff.sawTcsActive).toBe(false);
    expect(tcsOff.maxTireSlip).toBeGreaterThan(0.01);
  });

  it('triggers upshiftBrap only on DCT/AMT/quickshifter and scales crank RPM by engine type', () => {
    const mtSim = new VehicleSimulation();
    mtSim.switchEngine('V8-CrossPlane');
    mtSim.driveMode = 'race';
    mtSim.autoTransmission = false;
    mtSim.startEngine();
    const v8CrankRpm = mtSim.getTelemetry().rpm;
    stepSeconds(mtSim, 1.15);
    mtSim.shiftTo('1');
    stepSeconds(mtSim, 2.2, { ...IDLE_INPUT, keyThrottle: true });
    const mtUpshift = mtSim.shift(1);
    expect(mtUpshift?.upshiftBrap).toBeUndefined();

    const dctSim = new VehicleSimulation();
    dctSim.switchEngine('V8-FlatPlane');
    dctSim.driveMode = 'race';
    dctSim.autoTransmission = false;
    dctSim.startEngine();
    stepSeconds(dctSim, 1.0);
    dctSim.shiftTo('1');
    stepSeconds(dctSim, 2.2, { ...IDLE_INPUT, keyThrottle: true });
    const dctUpshift = dctSim.shift(1);
    expect(dctUpshift?.upshiftBrap).toBeGreaterThan(0.5);

    const rotarySim = new VehicleSimulation();
    rotarySim.switchEngine('Rotary-4');
    rotarySim.startEngine();
    expect(rotarySim.getTelemetry().rpm).toBeGreaterThan(v8CrankRpm + 80);

    const lfaSim = new VehicleSimulation();
    lfaSim.switchEngine('V10');
    lfaSim.driveMode = 'race';
    lfaSim.autoTransmission = false;
    lfaSim.startEngine();
    stepSeconds(lfaSim, 1.0);
    lfaSim.shiftTo('1');
    stepSeconds(lfaSim, 2.2, { ...IDLE_INPUT, keyThrottle: true });
    const lfaUpshift = lfaSim.shift(1);
    expect(lfaUpshift?.upshiftBrap).toBeDefined();
    expect(lfaUpshift!.upshiftBrap!).toBeLessThan(dctUpshift!.upshiftBrap!);
  });

  it('emits sparkCut during 2-step launch control hold', () => {
    const sim = new VehicleSimulation();
    sim.switchEngine('Inline-3');
    sim.driveMode = 'sport';
    sim.startEngine();
    stepSeconds(sim, 1.0);
    sim.shiftTo('1');

    let sawSparkCut = false;
    let nowMs = 1000;
    for (let i = 0; i < 90; i++) {
      nowMs += 1000 / 60;
      const res = sim.step(1 / 60, nowMs, { ...IDLE_INPUT, keyThrottle: true, keyBrake: true });
      if (res.audio.sparkCut) sawSparkCut = true;
    }
    expect(sawSparkCut).toBe(true);
  });

  it('produces RWD 1st-gear wheelspin for V8-Supercharged and brake lockup with TCS off', () => {
    const sim = new VehicleSimulation();
    sim.switchEngine('V8-Supercharged');
    sim.autoTransmission = false;
    sim.tcsEnabled = false;
    sim.startEngine();
    stepSeconds(sim, 1.15);
    sim.shiftTo('1');

    const wot = stepSeconds(sim, 2.2, { ...IDLE_INPUT, keyThrottle: true });
    expect(wot.lastResult.telemetry.speedKmh).toBeGreaterThan(40);

    let maxAccelSlip = 0;
    let nowMs = 5000;
    for (let i = 0; i < 60; i++) {
      nowMs += 1000 / 60;
      const step = sim.step(1 / 60, nowMs, { ...IDLE_INPUT, keyThrottle: true });
      maxAccelSlip = Math.max(maxAccelSlip, step.audio.tireSlip ?? 0);
    }
    expect(maxAccelSlip).toBeGreaterThan(0.08);

    let maxBrakeSlip = 0;
    for (let i = 0; i < 60; i++) {
      nowMs += 1000 / 60;
      const step = sim.step(1 / 60, nowMs, { ...IDLE_INPUT, keyBrake: true });
      maxBrakeSlip = Math.max(maxBrakeSlip, step.audio.tireSlip ?? 0);
    }
    expect(maxBrakeSlip).toBeGreaterThan(0.1);
  });

  it('keeps EGT at ambient during cranking, heats under WOT, and cools faster under DFCO than off', () => {
    const sim = new VehicleSimulation();
    sim.switchEngine('Inline-3');
    sim.autoTransmission = false;
    sim.startEngine();
    const whileCranking = stepSeconds(sim, 0.3).lastResult.telemetry;
    expect(whileCranking.ignitionStage).toBe('CRANKING');
    expect(whileCranking.exhaustTempC).toBeCloseTo(28, 1);

    stepSeconds(sim, 1.0);
    sim.shiftTo('2');
    const hot = stepSeconds(sim, 6.0, { ...IDLE_INPUT, keyThrottle: true }).lastResult.telemetry;
    expect(hot.exhaustTempC).toBeGreaterThan(650);

    const afterDfco = stepSeconds(sim, 2.0, IDLE_INPUT).lastResult.telemetry;
    const dfcoDrop = hot.exhaustTempC - afterDfco.exhaustTempC;

    sim.stopEngine();
    const afterOff = stepSeconds(sim, 2.0, IDLE_INPUT).lastResult.telemetry;
    const offDrop = afterDfco.exhaustTempC - afterOff.exhaustTempC;
    expect(dfcoDrop).toBeGreaterThan(offDrop * 2);
  });

  it('keeps supercharged/NA launch hold steady without sparkCut and separates ABS from wheelspin', () => {
    const scSim = new VehicleSimulation();
    scSim.switchEngine('V8-Supercharged');
    scSim.driveMode = 'race';
    scSim.startEngine();
    stepSeconds(scSim, 1.15);
    scSim.shiftTo('1');

    let sawScSparkCut = false;
    let nowMs = 1000;
    for (let i = 0; i < 90; i++) {
      nowMs += 1000 / 60;
      const res = scSim.step(1 / 60, nowMs, { ...IDLE_INPUT, keyThrottle: true, keyBrake: true });
      if (res.audio.sparkCut) sawScSparkCut = true;
    }
    expect(sawScSparkCut).toBe(false);

    // Accelerate with TCS ON then slam brakes to verify ABS chirp without WHEELSPIN flag
    stepSeconds(scSim, 2.2, { ...IDLE_INPUT, keyThrottle: true });
    let maxAbsSlip = 0;
    let sawFalseWheelspin = false;
    for (let i = 0; i < 60; i++) {
      nowMs += 1000 / 60;
      const res = scSim.step(1 / 60, nowMs, { ...IDLE_INPUT, keyBrake: true });
      maxAbsSlip = Math.max(maxAbsSlip, res.audio.tireSlip ?? 0);
      if (res.telemetry.isWheelspin) sawFalseWheelspin = true;
    }
    expect(maxAbsSlip).toBeGreaterThan(0.08);
    expect(sawFalseWheelspin).toBe(false);
  });
});
