import { ENGINES } from '../data/engines';
import type { EngineAudioUpdate } from './AudioEngine';
import { calculateEngineTorque, getCrankProfile, getEgtProfile } from '../utils/engineUtils';
import {
  DRIVE_MODES,
  DriveMode,
  getShiftThresholds,
  computeClosedLoopBlipThrottle,
  mapThrottleResponse,
} from '../utils/transmission';

export type IgnitionStage = 'OFF' | 'IGN ON' | 'CRANKING' | 'COLD START' | 'RUNNING';

export interface SimInput {
  keyThrottle: boolean;
  keyBrake: boolean;
  keyClutch: boolean;
  gamepadThrottle?: number;
  gamepadBrake?: number;
  mouseThrottleActive: boolean;
  mouseBrakeActive: boolean;
  mouseClutchActive: boolean;
}

export interface SimTelemetry {
  rpm: number;
  speedKmh: number;
  throttle: number;
  brake: number;
  clutch: number;
  boostBar: number;
  isFuelCut: boolean;
  time0to100: number | null;
  time0to200: number | null;
  gForce: number;
  exhaustTempC: number;
  engineTempC: number;
  isLaunchControl: boolean;
  isWheelspin: boolean;
  isTcsActive: boolean;
  ignitionStage: IgnitionStage;
  isIgnitionOn: boolean;
  gaugeSweep: number;
  gear: string;
  isStarted: boolean;
}

export interface SimHapticPulse {
  duration: number;
  weak: number;
  strong: number;
}

export interface SimEvents {
  startupBark?: number;
  upshiftBrap?: number;
  shiftClunk?: number;
  stalled?: boolean;
  gearChanged?: string;
  hapticPulses: SimHapticPulse[];
}

export interface SimStepResult {
  telemetry: SimTelemetry;
  audio: EngineAudioUpdate;
  events: SimEvents;
  hapticsActiveRpmRatio?: number;
  finalThrottleInput: number;
}

export function getEngineGears(engineId: string): string[] {
  return ['N', ...Object.keys(ENGINES[engineId].gears)];
}

const ECT_IDLE_POINTS: [number, number][] = [
  [20, 1.0],
  [40, 0.56],
  [60, 0.2],
  [78, 0.0],
];

function getEctColdFactor(tempC: number): number {
  if (tempC <= ECT_IDLE_POINTS[0][0]) return ECT_IDLE_POINTS[0][1];
  const lastIdx = ECT_IDLE_POINTS.length - 1;
  if (tempC >= ECT_IDLE_POINTS[lastIdx][0]) return ECT_IDLE_POINTS[lastIdx][1];
  for (let i = 0; i < lastIdx; i++) {
    const [t0, f0] = ECT_IDLE_POINTS[i];
    const [t1, f1] = ECT_IDLE_POINTS[i + 1];
    if (tempC >= t0 && tempC <= t1) {
      return f0 + ((tempC - t0) / (t1 - t0)) * (f1 - f0);
    }
  }
  return 0;
}

export class VehicleSimulation {
  engineId = 'V8-CrossPlane';
  gear = 'N';
  isIgnitionOn = false;
  isStarted = false;
  autoClutch = true;
  autoTransmission = true;
  tcsEnabled = true;
  driveMode: DriveMode = 'race';

  private rpm = 0;
  private displayRpm = 0;
  private throttle = 0;
  private brake = 0;
  private clutch = 0;

  private starterTimer = 0;
  private startupFlareTimer = 0;
  private engineTempC = 28;
  private sweepTimer = 0;
  private wasLocked = false;

  private isShifting = false;
  private shiftTimer = 0;
  private shiftDirection = 0;
  private virtualSpeed = 0;
  private torqueTransferred = 0;

  private revLimiterCooldown = 0;
  private stallTimer = 0;
  private autoShiftCooldown = 0;
  private boost = 0;
  private isFuelCut = false;
  private ignitionCutTimer = 0;
  private limiterCycle = 0;
  private launchCycle = 0;
  private tcsCutCycle = 0;
  private absCycle = 0;
  private exhaustTempC = 28;
  private tireSlip = 0;
  private accelTireSlip = 0;
  private brakeTireSlip = 0;
  private wasSpinning = false;
  private prevSpeed = 0;
  private gForce = 0;
  private runActive = false;
  private runTime = 0;
  private time0to100: number | null = null;
  private time0to200: number | null = null;
  private isLaunchControl = false;
  private isTcsActive = false;

  turnIgnitionOn(): void {
    if (!this.isIgnitionOn && !this.isStarted) {
      this.isIgnitionOn = true;
      this.sweepTimer = 1.05;
    }
  }

  turnIgnitionOff(): void {
    this.isIgnitionOn = false;
    this.sweepTimer = 0;
    this.stopEngine();
  }

  startEngine(): void {
    if (!this.isIgnitionOn) {
      this.isIgnitionOn = true;
      this.sweepTimer = 1.05;
    }
    const { crankRpm, crankDurationSec } = getCrankProfile(ENGINES[this.engineId]);
    const coldNow = getEctColdFactor(this.engineTempC);
    this.starterTimer = crankDurationSec + coldNow * 0.18;
    this.startupFlareTimer = 0;
    this.rpm = crankRpm;
    this.displayRpm = crankRpm;
    this.isStarted = true;
    this.stallTimer = 0;
  }

  stopEngine(): void {
    this.starterTimer = 0;
    this.startupFlareTimer = 0;
    this.isStarted = false;
    this.isTcsActive = false;
    this.tcsCutCycle = 0;
    this.absCycle = 0;
    this.wasSpinning = false;
  }

  switchEngine(newEngineId: string): SimTelemetry {
    this.engineId = newEngineId;
    const cfg = ENGINES[newEngineId];

    this.virtualSpeed = 0;
    this.prevSpeed = 0;
    this.torqueTransferred = 0;
    this.boost = 0;
    this.tireSlip = 0;
    this.accelTireSlip = 0;
    this.brakeTireSlip = 0;
    this.wasSpinning = false;
    this.runActive = false;
    this.runTime = 0;
    this.time0to100 = null;
    this.time0to200 = null;
    this.gForce = 0;
    this.isLaunchControl = false;
    this.isTcsActive = false;
    this.tcsCutCycle = 0;
    this.absCycle = 0;
    this.isFuelCut = false;
    this.exhaustTempC = this.isStarted ? getEgtProfile(cfg).idleC : 28;
    this.engineTempC = this.isStarted ? 88 : 28;
    this.starterTimer = 0;
    this.startupFlareTimer = 0;
    this.isShifting = false;
    this.shiftTimer = 0;
    this.shiftDirection = 0;
    this.ignitionCutTimer = 0;
    this.autoShiftCooldown = 0;
    this.stallTimer = 0;
    this.wasLocked = false;

    const validGears = getEngineGears(newEngineId);
    if (!validGears.includes(this.gear)) {
      this.gear = validGears[validGears.length - 1];
    }

    if (this.isStarted) {
      this.rpm = cfg.idle;
      this.displayRpm = cfg.idle;
    } else {
      this.rpm = 0;
      this.displayRpm = 0;
    }

    return this.getTelemetry();
  }

  private triggerShiftStateMachine(
    nextIdx: number,
    direction: number
  ): { gear: string; upshiftBrap?: number; haptic: SimHapticPulse } {
    const profile = DRIVE_MODES[this.driveMode];
    const engine = ENGINES[this.engineId];

    const shiftScale =
      engine.transmissionType === 'dct' ? 0.5 : engine.transmissionType === 'amt' ? 0.85 : 1.0;
    this.shiftDirection = direction;
    this.isShifting = true;
    this.shiftTimer =
      (direction > 0 ? profile.upshiftDurationSec : profile.downshiftDurationSec) * shiftScale;

    let upshiftBrap: number | undefined;
    const hasShiftCut =
      engine.transmissionType === 'dct' ||
      engine.transmissionType === 'amt' ||
      engine.id === 'V4';
    if (
      hasShiftCut &&
      direction > 0 &&
      this.gear !== 'N' &&
      this.isStarted &&
      this.throttle >= profile.upshiftBrapMinThrottle &&
      this.rpm > engine.redline * 0.45
    ) {
      this.ignitionCutTimer = profile.ignitionCutSec;
      upshiftBrap =
        engine.id === 'V10'
          ? 0.22 + this.throttle * 0.14
          : engine.id === 'W-Engine'
            ? 0.5 + this.throttle * 0.3
            : engine.id === 'V4'
              ? 0.72 + this.throttle * 0.38
              : 0.65 + this.throttle * 0.35;
    }

    const nextGear = getEngineGears(this.engineId)[nextIdx];
    this.gear = nextGear;

    return {
      gear: nextGear,
      upshiftBrap,
      haptic: { duration: 50, weak: 0.6, strong: 0.1 },
    };
  }

  shift(direction: number): { gear: string; upshiftBrap?: number; haptic: SimHapticPulse } | null {
    if (this.isShifting) return null;
    const gears = getEngineGears(this.engineId);
    const currentIdx = gears.indexOf(this.gear);
    const nextIdx = Math.max(0, Math.min(gears.length - 1, currentIdx + direction));
    if (currentIdx === nextIdx) return null;
    return this.triggerShiftStateMachine(nextIdx, direction);
  }

  shiftTo(targetGear: string): { gear: string; upshiftBrap?: number; haptic: SimHapticPulse } | null {
    if (this.isShifting) return null;
    const gears = getEngineGears(this.engineId);
    const currentIdx = gears.indexOf(this.gear);
    const nextIdx = gears.indexOf(targetGear);
    if (nextIdx < 0 || currentIdx === nextIdx) return null;
    return this.triggerShiftStateMachine(nextIdx, nextIdx > currentIdx ? 1 : -1);
  }

  setManualThrottle(val: number): void {
    this.throttle = Math.max(0, Math.min(1, val));
  }

  setManualBrake(val: number): void {
    this.brake = Math.max(0, Math.min(1, val));
  }

  setManualClutch(val: number): void {
    this.clutch = Math.max(0, Math.min(1, val));
  }

  private getColdProgress(): number {
    return this.isStarted ? getEctColdFactor(this.engineTempC) : 0;
  }

  getIgnitionStage(): IgnitionStage {
    if (!this.isIgnitionOn && !this.isStarted) return 'OFF';
    if (this.isIgnitionOn && !this.isStarted) return 'IGN ON';
    if (this.starterTimer > 0) return 'CRANKING';
    if (this.getColdProgress() > 0.05) return 'COLD START';
    return 'RUNNING';
  }

  private getGaugeSweep(): number {
    if (this.sweepTimer <= 0) return 0;
    const elapsed = 1.05 - this.sweepTimer;
    if (elapsed < 0.48) {
      const p = elapsed / 0.48;
      return 1 - Math.pow(1 - p, 2);
    }
    if (elapsed < 0.58) return 1;
    const p = Math.min(1, (elapsed - 0.58) / 0.47);
    return 0.5 * (1 + Math.cos(Math.PI * p));
  }

  getTelemetry(): SimTelemetry {
    return {
      rpm: this.displayRpm,
      speedKmh: this.virtualSpeed * 3.6,
      throttle: this.throttle,
      brake: this.brake,
      clutch: this.clutch,
      boostBar: this.boost * (ENGINES[this.engineId].maxBoostBar ?? 1.65),
      isFuelCut: this.isFuelCut,
      time0to100: this.time0to100,
      time0to200: this.time0to200,
      gForce: this.gForce,
      exhaustTempC: this.exhaustTempC,
      engineTempC: this.engineTempC,
      isLaunchControl: this.isLaunchControl,
      isWheelspin: this.accelTireSlip > 0.08,
      isTcsActive: this.isTcsActive,
      ignitionStage: this.getIgnitionStage(),
      isIgnitionOn: this.isIgnitionOn,
      gaugeSweep: this.getGaugeSweep(),
      gear: this.gear,
      isStarted: this.isStarted,
    };
  }

  step(rawDt: number, nowMs: number, input: SimInput): SimStepResult {
    const dt = Math.min(Math.max(rawDt, 0.0001), 0.1);
    const events: SimEvents = { hapticPulses: [] };
    const activeProfile = DRIVE_MODES[this.driveMode];
    const deadzone = 0.05;

    if (this.sweepTimer > 0) {
      this.sweepTimer = Math.max(0, this.sweepTimer - dt);
    }

    // Input ramping
    if (input.keyThrottle) {
      this.throttle = Math.min(1, this.throttle + dt * activeProfile.throttleRiseRate);
    } else if (input.gamepadThrottle !== undefined && input.gamepadThrottle > deadzone) {
      this.throttle = input.gamepadThrottle;
    } else if (!input.mouseThrottleActive) {
      const decayRate = this.isShifting ? 0.45 : activeProfile.throttleDecayRate;
      this.throttle = Math.max(0, this.throttle - dt * decayRate);
    }

    if (input.keyBrake) {
      this.brake = Math.min(1, this.brake + dt * 4.5);
    } else if (input.gamepadBrake !== undefined && input.gamepadBrake > deadzone) {
      this.brake = input.gamepadBrake;
    } else if (!input.mouseBrakeActive) {
      this.brake = Math.max(0, this.brake - dt * 5.0);
    }

    if (input.keyClutch) {
      this.clutch = Math.min(1, this.clutch + dt * 10.0);
    } else if (!input.mouseClutchActive) {
      this.clutch = Math.max(0, this.clutch - dt * 7.5);
    }

    let rawClutch = this.clutch;
    const currentThrottle = this.throttle;
    const currentBrake = this.brake;
    const finalThrottleInput = mapThrottleResponse(currentThrottle, this.driveMode);

    const engine = ENGINES[this.engineId];
    const gears = getEngineGears(this.engineId);
    let currentGear = this.gear;
    let gearIdx = gears.indexOf(currentGear);
    let currentRpm = this.rpm;

    // Starter and cold-start sequence
    const wasStarterActive = this.starterTimer > 0;
    const isStarterActive = this.isStarted && wasStarterActive;
    if (isStarterActive) {
      this.starterTimer = Math.max(0, this.starterTimer - dt);
      const { crankRpm } = getCrankProfile(engine);
      const firesPerRev = engine.cylinders / (engine.strokes === 2 ? 1 : 2);
      const compHz = (crankRpm / 60) * firesPerRev;
      const crankOsc = crankRpm + Math.sin(nowMs * 0.001 * 2 * Math.PI * compHz) * (crankRpm * 0.12);
      if (this.starterTimer > 0.16) {
        currentRpm = crankOsc;
      } else {
        const catchProgress = 1 - this.starterTimer / 0.16;
        currentRpm = crankOsc + (engine.idle * 0.82 - crankOsc) * catchProgress;
      }
      if (this.starterTimer <= 0) {
        const coldNow = this.getColdProgress();
        events.startupBark = 0.65 + 0.35 * coldNow;
        this.startupFlareTimer = 0.32 + 0.25 * coldNow;
        currentRpm = Math.max(currentRpm, engine.idle * 0.82);
      }
    }

    const starterStillActive = this.isStarted && this.starterTimer > 0;

    if (this.isStarted && !starterStillActive && this.startupFlareTimer > 0) {
      this.startupFlareTimer = Math.max(0, this.startupFlareTimer - dt);
    }
    if (this.isStarted && !starterStillActive) {
      const targetCoolant = 90 + finalThrottleInput * 14;
      const warmRate = dt * (0.075 + finalThrottleInput * 0.38);
      this.engineTempC += (targetCoolant - this.engineTempC) * Math.min(1, warmRate);
    } else {
      this.engineTempC += (28 - this.engineTempC) * Math.min(1, dt * 0.015);
    }

    // Shift timer
    if (this.isShifting) {
      this.shiftTimer -= dt;
    }

    const wheelRadius = engine.wheelRadiusM || 0.33;
    let gearRatio = gearIdx > 0 ? engine.gears[currentGear] : 0;
    let totalRatio = gearIdx > 0 ? gearRatio * engine.finalDrive : 1;
    const drivetrainRpm =
      gearIdx > 0 ? (this.virtualSpeed * totalRatio * 30) / (Math.PI * wheelRadius) : 0;

    // Automatic transmission
    if (this.autoTransmission && this.isStarted && !starterStillActive && !this.isShifting) {
      this.autoShiftCooldown = Math.max(0, this.autoShiftCooldown - dt);
      if (this.autoShiftCooldown <= 0) {
        const nextGearName = gearIdx < gears.length - 1 ? gears[gearIdx + 1] : undefined;
        const { upshiftRpm, downshiftRpm } = getShiftThresholds(
          engine,
          finalThrottleInput,
          this.driveMode,
          currentGear,
          nextGearName,
          currentBrake
        );

        let canDownshift = false;
        if (gearIdx > 1) {
          const currentRatio = engine.gears[currentGear];
          const prevRatio = engine.gears[gears[gearIdx - 1]];
          const projectedRpm = drivetrainRpm * (prevRatio / currentRatio);
          canDownshift = projectedRpm < engine.redline * activeProfile.maxDownshiftProjectedRatio;
        }

        const isStoppingDownshift = this.virtualSpeed < 1.2 && gearIdx > 1;
        const isClutchNearLock = Math.abs(currentRpm - drivetrainRpm) < 400;
        const allowAutoUpshift =
          (currentBrake < 0.05 && finalThrottleInput > 0.04) ||
          drivetrainRpm > engine.redline * 0.98;

        let shiftRes: { gear: string; upshiftBrap?: number; haptic: SimHapticPulse } | null = null;
        if (
          allowAutoUpshift &&
          drivetrainRpm > upshiftRpm &&
          isClutchNearLock &&
          gearIdx < gears.length - 1 &&
          gearIdx > 0
        ) {
          shiftRes = this.shift(1);
          this.autoShiftCooldown = activeProfile.upshiftCooldownSec;
        } else if (
          gearIdx > 1 &&
          (drivetrainRpm < downshiftRpm || isStoppingDownshift) &&
          canDownshift
        ) {
          shiftRes = this.shift(-1);
          this.autoShiftCooldown =
            finalThrottleInput > 0.78 || currentBrake > 0.55
              ? activeProfile.downshiftCooldownSec * 0.55
              : activeProfile.downshiftCooldownSec;
        } else if (gearIdx === 0 && finalThrottleInput > 0.12 && currentBrake < 0.1) {
          shiftRes = this.shift(1);
          this.autoShiftCooldown = 0.8;
        }

        if (shiftRes) {
          events.gearChanged = shiftRes.gear;
          if (shiftRes.upshiftBrap !== undefined) events.upshiftBrap = shiftRes.upshiftBrap;
          events.hapticPulses.push(shiftRes.haptic);
          currentGear = this.gear;
          gearIdx = gears.indexOf(currentGear);
          gearRatio = gearIdx > 0 ? engine.gears[currentGear] : 0;
          totalRatio = gearIdx > 0 ? gearRatio * engine.finalDrive : 1;
        }
      }
      this.clutch = 0;
      rawClutch = 0;
    }

    const rpmRatio = Math.max(0, currentRpm / engine.redline);

    // Launch control
    const isLaunchControlActive =
      this.isStarted &&
      !starterStillActive &&
      gearIdx === 1 &&
      this.virtualSpeed < 1.5 &&
      currentBrake > 0.5 &&
      finalThrottleInput > 0.6 &&
      this.driveMode !== 'comfort';
    this.isLaunchControl = isLaunchControlActive;

    // Clutch engagement
    const bitePoint = 0.5;
    const biteWindow = 0.45;
    let clutchEngagement = 0;
    if (rawClutch < bitePoint - biteWindow) {
      clutchEngagement = 1.0;
    } else if (rawClutch > bitePoint + biteWindow) {
      clutchEngagement = 0.0;
    } else {
      const normalized = (rawClutch - (bitePoint - biteWindow)) / (biteWindow * 2);
      clutchEngagement = Math.pow(1 - normalized, 1.2);
    }

    if (this.autoClutch && gearIdx > 0 && rawClutch < 0.1) {
      const lockSafeRpm = engine.idle + 150;
      const launchTargetRpm =
        engine.idle + 650 + finalThrottleInput * Math.min(2000, engine.redline * 0.2);

      if (
        isLaunchControlActive ||
        (currentBrake > 0.05 && drivetrainRpm < lockSafeRpm) ||
        (this.virtualSpeed < 1.5 && finalThrottleInput < 0.05)
      ) {
        clutchEngagement = 0.0;
      } else if (drivetrainRpm < lockSafeRpm) {
        if (currentRpm <= engine.idle + 50) {
          clutchEngagement = 0.0;
        } else {
          const t = Math.min(
            1.0,
            (currentRpm - (engine.idle + 50)) /
              Math.max(350, launchTargetRpm - (engine.idle + 50))
          );
          const speedBlend = Math.pow(
            Math.min(1, Math.max(0, drivetrainRpm / Math.max(1, lockSafeRpm))),
            4
          );
          clutchEngagement = t * (0.55 + 0.45 * speedBlend);
        }
      } else {
        clutchEngagement = 1.0;
      }
    }

    if (this.isShifting || gearIdx === 0 || isLaunchControlActive) {
      clutchEngagement = 0.0;
    }

    // Forced induction boost
    let targetBoost = 0;
    let boostBuildSpeed = 4.2;
    if (this.isStarted && !starterStillActive) {
      if (engine.turbo) {
        targetBoost = isLaunchControlActive
          ? 0.85
          : finalThrottleInput * Math.min(1, rpmRatio * 1.45);
        boostBuildSpeed = this.engineId === 'W-Engine' ? 1.8 : 4.2;
      } else if (engine.supercharged) {
        targetBoost = finalThrottleInput * Math.min(1, 0.25 + rpmRatio * 0.85);
        boostBuildSpeed = 14.0;
      }
    }
    this.boost += (targetBoost - this.boost) * Math.min(1, dt * boostBuildSpeed);

    // Shift cut and rev-match blip
    if (this.ignitionCutTimer > 0) {
      this.ignitionCutTimer = Math.max(0, this.ignitionCutTimer - dt);
    }

    let autoThrottleOverride = finalThrottleInput;
    if (this.isShifting && this.autoClutch) {
      if (this.shiftDirection === 1) {
        if (!(gearIdx === 1 && this.virtualSpeed < 1.0)) {
          autoThrottleOverride = 0;
        }
      } else if (this.shiftDirection === -1 && activeProfile.autoBlipEnabled && gearIdx > 0) {
        const targetRatio = engine.gears[currentGear] * engine.finalDrive;
        const targetRpm = (this.virtualSpeed * targetRatio * 30) / (Math.PI * wheelRadius);
        autoThrottleOverride = computeClosedLoopBlipThrottle(
          currentRpm,
          targetRpm,
          engine.redline
        );
      }
    }

    // Rev limiter and 2-step hold
    let softLimiterCeiling = 1.0;
    const launchRpm = engine.launchRpm ?? Math.round(engine.redline * 0.45);
    const hasTwoStepCut = engine.turbo || engine.layout === 'rotary';
    let isLaunchHold = false;
    let audioLaunchCut = false;

    if (isLaunchControlActive) {
      this.isFuelCut = false;
      if (currentRpm >= launchRpm - 180) {
        isLaunchHold = true;
        softLimiterCeiling = 0.25;
        if (hasTwoStepCut) {
          const lcPeriod =
            engine.layout === 'rotary' ? 0.036 : engine.id === 'W-Engine' ? 0.085 : 0.062;
          const lcDuty = engine.layout === 'rotary' ? 0.3 : 0.38;
          this.launchCycle = (this.launchCycle + dt) % lcPeriod;
          audioLaunchCut = this.launchCycle < lcPeriod * lcDuty;
        } else {
          this.launchCycle = 0;
        }
      } else {
        this.launchCycle = 0;
      }
    } else if (activeProfile.limiterStyle === 'soft') {
      this.isFuelCut = false;
      this.limiterCycle = 0;
      if (currentRpm > engine.redline - 150) {
        softLimiterCeiling = Math.max(0, 1.0 - (currentRpm - (engine.redline - 150)) / 190);
      }
    } else {
      if (currentRpm >= engine.redline) {
        const inertiaScale = Math.min(1.45, Math.max(0.7, 0.65 + (engine.inertia / 0.06) * 0.35));
        const period = (activeProfile.limiterCutPeriodSec || 0.055) * inertiaScale;
        this.limiterCycle = (this.limiterCycle + dt) % period;
        this.isFuelCut = this.limiterCycle < period * 0.6;
      } else if (currentRpm < engine.redline - 45) {
        this.isFuelCut = false;
        this.limiterCycle = 0;
      }
    }

    const flareThrottle =
      this.isStarted &&
      !starterStillActive &&
      this.startupFlareTimer > 0 &&
      currentRpm < Math.min(engine.redline * 0.35, engine.idle + 1150)
        ? 0.45 * (this.startupFlareTimer / 0.55)
        : 0;

    const isIgnitionCut = this.isFuelCut || this.ignitionCutTimer > 0;
    const effectiveThrottle = isIgnitionCut
      ? 0
      : Math.min(softLimiterCeiling, Math.max(autoThrottleOverride, flareThrottle));

    const coldProgress = this.getColdProgress();
    const baseModeOffset =
      this.driveMode === 'race' ? 95 : this.driveMode === 'sport' ? 45 : 0;
    const modeIdleOffset = Math.min(180, baseModeOffset * Math.max(1, engine.idle / 750));
    const wanderAmp = Math.min(
      60,
      10 + (1 - engine.balanceFactor) * 45 + engine.audio.lope * 65
    );
    const tSec = nowMs * 0.001;
    const idleWander =
      Math.sin(tSec * 2.3) * wanderAmp * 0.65 +
      Math.sin(tSec * 5.7 + 1.1) * wanderAmp * 0.35;
    const effectiveIdle = Math.max(
      engine.idle * 0.92,
      engine.idle +
        modeIdleOffset +
        coldProgress * Math.min(600, engine.idle * 0.65) +
        idleWander
    );

    const rawEngineTorque = calculateEngineTorque(
      this.engineId,
      currentRpm,
      { ...engine, idle: effectiveIdle },
      effectiveThrottle,
      this.isStarted && !starterStillActive,
      gearIdx === 0
    );
    const engineTorque =
      engine.turbo && rawEngineTorque > 0
        ? rawEngineTorque * (0.62 + 0.38 * Math.min(1, this.boost))
        : rawEngineTorque;

    if (this.isFuelCut) {
      if (this.revLimiterCooldown <= 0) {
        this.revLimiterCooldown = 0.045;
        events.hapticPulses.push({ duration: 40, weak: 1.0, strong: 1.0 });
      }
    }
    if (this.revLimiterCooldown > 0) this.revLimiterCooldown -= dt;

    // Drivetrain and longitudinal dynamics (SI)
    const VEHICLE_MASS = engine.vehicleMassKg;
    const RAD_TO_RPM = 60 / (2 * Math.PI);

    const compressionInertia = (1 - effectiveThrottle) * (engine.inertia * 0.5) * (1 - rpmRatio);
    const baseInertia = (engine.inertia + compressionInertia) * 1.4;
    const effectiveEngineInertia = gearIdx > 0 ? baseInertia * 1.15 : baseInertia;
    const drivetrainInertia =
      gearIdx > 0 ? VEHICLE_MASS * Math.pow(wheelRadius / totalRatio, 2) : 0.1;

    const deltaRpm = currentRpm - drivetrainRpm;

    const rollingDrag = this.virtualSpeed > 0.05 ? VEHICLE_MASS * 0.14 : 0;
    const aeroDrag = engine.aeroDragCoeff * this.virtualSpeed * this.virtualSpeed;
    const maxBrakeG = Math.max(0.95, engine.maxTractionG * 1.05);
    const brakeDemandG = currentBrake * 1.25;
    const effectiveBrakeG = Math.min(brakeDemandG, maxBrakeG);
    const brakeForce = this.virtualSpeed > 0.01 ? effectiveBrakeG * VEHICLE_MASS * 9.81 : 0;
    const roadLoadForceN = rollingDrag + aeroDrag + brakeForce;

    let brakeSlipTarget = 0;
    if (this.virtualSpeed > 2.5 && brakeDemandG > maxBrakeG) {
      const speedFactor = Math.min(1, this.virtualSpeed / 12);
      if (this.tcsEnabled) {
        const absPeriod = Math.max(0.058, Math.min(0.12, 0.115 - (this.virtualSpeed / 60) * 0.05));
        this.absCycle = (this.absCycle + dt) % absPeriod;
        brakeSlipTarget = (this.absCycle < absPeriod * 0.42 ? 0.42 : 0) * speedFactor;
      } else {
        this.absCycle = 0;
        brakeSlipTarget =
          Math.min(1, ((brakeDemandG - maxBrakeG) / maxBrakeG) * 2.2) * speedFactor;
      }
    } else {
      this.absCycle = 0;
    }

    if (this.isShifting && this.shiftTimer <= 0) {
      this.isShifting = false;
      const shockImpact = Math.min(1.0, Math.abs(deltaRpm) / 1500);
      events.hapticPulses.push({
        duration: 90,
        weak: 0.4,
        strong: 0.5 + shockImpact * 0.5,
      });
    }

    const capacityMultiplier = 2.6;
    const clutchCapacity = clutchEngagement * engine.peakTorqueNm * capacityMultiplier;
    const lockThreshold = 220;

    let isSpinning = false;
    let spinSlipTarget = 0;
    let launchSlipTarget = 0;
    let tcsAudioCut = false;
    let tcsIntervening = false;
    if (clutchEngagement > 0.8 && gearIdx > 0 && engineTorque > 0) {
      const rawWheelForce = (engineTorque * engine.drivetrainEfficiency * totalRatio) / wheelRadius;
      const maxTractionForce = VEHICLE_MASS * 9.81 * engine.maxTractionG;
      const spinEnterThreshold = this.wasSpinning
        ? maxTractionForce * (1 - 0.18 * this.accelTireSlip)
        : maxTractionForce * 1.02;
      if (rawWheelForce > spinEnterThreshold) {
        if (this.tcsEnabled) {
          tcsIntervening = true;
        } else {
          isSpinning = true;
          spinSlipTarget = Math.min(
            1,
            Math.max(
              (rawWheelForce - maxTractionForce) / maxTractionForce,
              Math.max(0, deltaRpm) / 2600
            )
          );
        }
      }
    }
    this.wasSpinning = isSpinning;

    const isLocked =
      !isSpinning && Math.abs(deltaRpm) < lockThreshold && clutchEngagement > 0.8 && gearIdx > 0;

    let torqueTransferred = 0;

    if (isLocked) {
      const effectiveEngineTorque =
        engineTorque > 0 ? engineTorque * engine.drivetrainEfficiency : engineTorque;
      const rawTractionForce = (effectiveEngineTorque * totalRatio) / wheelRadius;
      const maxTractionForce = VEHICLE_MASS * 9.81 * engine.maxTractionG;
      const tractionLimit = tcsIntervening ? maxTractionForce * 0.96 : maxTractionForce;
      const tractionForce = Math.min(rawTractionForce, tractionLimit);
      const netForce = tractionForce - roadLoadForceN;

      const effectiveMass =
        VEHICLE_MASS + effectiveEngineInertia * Math.pow(totalRatio / wheelRadius, 2);
      const linearAccel = netForce / effectiveMass;

      this.virtualSpeed = Math.max(0, this.virtualSpeed + linearAccel * dt);
      currentRpm = (this.virtualSpeed * 30 * totalRatio) / (Math.PI * wheelRadius);

      torqueTransferred = engineTorque;
      this.torqueTransferred = torqueTransferred;

      if (!this.wasLocked && Math.abs(deltaRpm) > 60) {
        const gearShock = (deltaRpm / 1500) * (1 / (totalRatio || 1));
        const inertiaFactor = engine.inertia / 0.05;
        const impulse = gearShock * (engine.peakTorqueNm / (VEHICLE_MASS * inertiaFactor));
        this.virtualSpeed = Math.max(0, this.virtualSpeed + impulse * 0.4);
        if (this.isStarted) {
          events.shiftClunk = Math.abs(gearShock);
        }
      }
      this.wasLocked = true;
    } else if (isSpinning) {
      this.wasLocked = false;
      const maxTractionForce = VEHICLE_MASS * 9.81 * engine.maxTractionG;
      const kineticGripFactor = 1 - 0.22 * this.tireSlip;
      const effectiveTractionForce = maxTractionForce * kineticGripFactor;
      const netForce = effectiveTractionForce - roadLoadForceN;
      this.virtualSpeed = Math.max(0, this.virtualSpeed + (netForce / VEHICLE_MASS) * dt);

      const tractionTorqueAtCrank =
        (effectiveTractionForce * wheelRadius) / (totalRatio * engine.drivetrainEfficiency);
      torqueTransferred = tractionTorqueAtCrank * 0.92;
      this.torqueTransferred = torqueTransferred;

      const engineAcc =
        ((engineTorque - torqueTransferred) / effectiveEngineInertia) * RAD_TO_RPM;
      currentRpm += engineAcc * dt;
    } else {
      this.wasLocked = false;
      const subSteps = 8;
      const subDt = dt / subSteps;
      let subRpm = currentRpm;
      let subSpeed = this.virtualSpeed;

      for (let i = 0; i < subSteps; i++) {
        const subDtRpm = gearIdx > 0 ? (subSpeed * 30 * totalRatio) / (Math.PI * wheelRadius) : 0;
        const subDelta = subRpm - subDtRpm;
        const subSlipFactor = Math.max(-1, Math.min(1, subDelta / 280));
        const subTorque = subSlipFactor * clutchCapacity;

        let engineLoadTorque = subTorque;
        const maxTractionTorque =
          gearIdx > 0
            ? (VEHICLE_MASS * 9.81 * engine.maxTractionG * wheelRadius) / totalRatio
            : 0;
        const rawDriveTorque = subTorque > 0 ? subTorque * engine.drivetrainEfficiency : subTorque;
        if (
          gearIdx > 0 &&
          !this.tcsEnabled &&
          clutchEngagement > 0.25 &&
          rawDriveTorque > maxTractionTorque * 1.02
        ) {
          engineLoadTorque =
            (maxTractionTorque / engine.drivetrainEfficiency) * (1 - 0.18 * this.accelTireSlip);
        }

        let subEngAcc = ((engineTorque - engineLoadTorque) / effectiveEngineInertia) * RAD_TO_RPM;
        if (gearIdx === 0 || this.clutch > 0.5) {
          const engineScale = engine.peakTorqueNm / 500;
          const dampingLowRpmReduction = subRpm < 1000 ? subRpm / 1000 : 1.0;
          const internalDrag = (subRpm / 1000) * 14 * (engine.inertia / 0.05);
          const subRpmRatio = Math.max(0, subRpm / engine.redline);
          const dampingForce =
            ((subRpm * 0.01 + Math.pow(subRpmRatio, 2) * 45) * engineScale + internalDrag) *
            dampingLowRpmReduction;
          subEngAcc -= dampingForce;
        }

        let nextRpm = !starterStillActive ? subRpm + subEngAcc * subDt : subRpm;
        let nextSpeed = subSpeed;

        if (gearIdx > 0) {
          const roadLoadTorque = (roadLoadForceN * wheelRadius) / totalRatio;
          if (clutchEngagement > 0.25 && rawDriveTorque > maxTractionTorque * 1.02) {
            if (this.tcsEnabled) {
              tcsIntervening = true;
            } else {
              launchSlipTarget = Math.max(
                launchSlipTarget,
                Math.min(1, (rawDriveTorque - maxTractionTorque) / maxTractionTorque)
              );
            }
          }
          const effectiveDriveTorque = Math.min(rawDriveTorque, maxTractionTorque);
          const drivetrainAcc = (effectiveDriveTorque - roadLoadTorque) / drivetrainInertia;
          nextSpeed = Math.max(0, subSpeed + drivetrainAcc * (wheelRadius / totalRatio) * subDt);
        } else {
          nextSpeed = Math.max(0, subSpeed - (roadLoadForceN / VEHICLE_MASS) * subDt);
        }

        const nextDtRpm = gearIdx > 0 ? (nextSpeed * 30 * totalRatio) / (Math.PI * wheelRadius) : 0;
        if (
          !starterStillActive &&
          gearIdx > 0 &&
          clutchEngagement > 0.5 &&
          subDelta * (nextRpm - nextDtRpm) <= 0
        ) {
          nextRpm = nextDtRpm;
        }

        subRpm = nextRpm;
        subSpeed = nextSpeed;
        torqueTransferred = subTorque;
      }

      if (!starterStillActive && isLaunchHold) {
        const holdTarget = launchRpm + Math.sin(nowMs * 0.045) * 18;
        subRpm += (holdTarget - subRpm) * Math.min(1, dt * 18);
      }

      currentRpm = subRpm;
      this.virtualSpeed = subSpeed;
      this.torqueTransferred = torqueTransferred;
    }

    this.isTcsActive = tcsIntervening;
    if (tcsIntervening) {
      this.tcsCutCycle = (this.tcsCutCycle + dt) % 0.075;
      tcsAudioCut = this.tcsCutCycle < 0.022;
    } else {
      this.tcsCutCycle = 0;
    }
    const accelSlipTarget = Math.max(spinSlipTarget, launchSlipTarget);
    this.accelTireSlip += (accelSlipTarget - this.accelTireSlip) * Math.min(1, dt * 10);
    const brakeRate = brakeSlipTarget > this.brakeTireSlip ? 35 : 24;
    this.brakeTireSlip += (brakeSlipTarget - this.brakeTireSlip) * Math.min(1, dt * brakeRate);
    this.tireSlip = Math.max(this.accelTireSlip, this.brakeTireSlip);

    // Stall detection and off-state decay
    if (this.isStarted && !starterStillActive) {
      const stallThreshold = Math.max(340, engine.idle * 0.45);
      if ((currentRpm < stallThreshold && clutchEngagement > 0.2) || currentRpm < 50) {
        this.stallTimer += dt;
        if (this.stallTimer > 0.12) {
          this.isStarted = false;
          this.stallTimer = 0;
          events.stalled = true;
        }
      } else {
        this.stallTimer = 0;
      }
    } else if (!this.isStarted) {
      if (currentRpm > 0 && clutchEngagement < 0.2) {
        const offDecayRate = Math.min(2400, Math.max(650, 120 / Math.max(0.03, engine.inertia)));
        currentRpm = Math.max(0, currentRpm - dt * offDecayRate);
      }
    }

    currentRpm = Math.min(engine.redline + 400, Math.max(0, currentRpm));
    this.rpm = currentRpm;
    this.displayRpm += (currentRpm - this.displayRpm) * 0.42;

    // Exhaust temperature and telemetry
    const speedKmh = this.virtualSpeed * 3.6;
    const loadRatio = Math.min(1, Math.abs(this.torqueTransferred) / Math.max(1, engine.peakTorqueNm));
    const egtProfile = getEgtProfile(engine);
    const isRunning = this.isStarted && !starterStillActive;
    const inGear = gearIdx > 0 && clutchEngagement > 0.2;
    const isDfco = isRunning && effectiveThrottle < 0.02 && currentRpm > engine.idle + 350;
    const rawLoad = inGear
      ? Math.max(effectiveThrottle, loadRatio * 0.85)
      : effectiveThrottle * 0.45;
    const thermalLoad = Math.pow(Math.min(1, Math.max(0, rawLoad)), 0.62);
    const airflowCoolC = Math.min(55, (speedKmh / 240) * 55);

    let targetTemp: number;
    if (!isRunning) {
      targetTemp = 28;
    } else if (isDfco) {
      targetTemp = Math.max(160, egtProfile.idleC - 110 - rpmRatio * 70 - airflowCoolC * 0.5);
    } else {
      const boostHeat =
        engine.turbo || engine.supercharged ? this.boost * egtProfile.boostSpanC : 0;
      const antiLagHeat = isLaunchHold
        ? hasTwoStepCut
          ? 85
          : 20
        : this.ignitionCutTimer > 0
          ? 45
          : 0;
      targetTemp =
        egtProfile.idleC +
        thermalLoad * egtProfile.loadSpanC +
        rpmRatio * egtProfile.rpmSpanC * (inGear ? 1.0 : 0.6) +
        boostHeat +
        antiLagHeat -
        airflowCoolC * 0.4;
    }

    const rate = !isRunning
      ? egtProfile.offCoolRate
      : targetTemp > this.exhaustTempC
        ? egtProfile.heatRate * (0.65 + 0.55 * thermalLoad)
        : isDfco
          ? egtProfile.dfcoCoolRate * (0.8 + 0.9 * rpmRatio + (speedKmh / 250) * 0.5)
          : egtProfile.dfcoCoolRate * 0.55;
    this.exhaustTempC += (targetTemp - this.exhaustTempC) * Math.min(1, dt * rate);

    const instG = (this.virtualSpeed - this.prevSpeed) / (Math.max(0.001, dt) * 9.81);
    this.prevSpeed = this.virtualSpeed;
    this.gForce += (instG - this.gForce) * Math.min(1, dt * 12);

    if (speedKmh < 0.5) {
      this.runActive = false;
      this.runTime = 0;
    } else {
      if (!this.runActive && speedKmh >= 1.0) {
        this.runActive = true;
        this.runTime = 0;
        this.time0to100 = null;
        this.time0to200 = null;
      }
      if (this.runActive) {
        this.runTime += dt;
        if (speedKmh >= 100 && this.time0to100 === null) {
          this.time0to100 = this.runTime;
        }
        if (speedKmh >= 200 && this.time0to200 === null) {
          this.time0to200 = this.runTime;
        }
      }
    }

    const roughness =
      starterStillActive || (currentRpm < engine.idle + 400 && finalThrottleInput > 0.6 && gearIdx > 0)
        ? 0.55
        : 0.08 * (1 - engine.balanceFactor);
    const popMinC = egtProfile.idleC + 80;
    const tempPopScale = Math.min(1, Math.max(0, (this.exhaustTempC - popMinC) / 180));

    const tcsAudioThrottle = tcsIntervening
      ? effectiveThrottle * (tcsAudioCut ? 0.52 : 0.82)
      : effectiveThrottle;
    const isRaceSparkLimiter = this.isFuelCut && engine.layout === 'rotary';
    const isShiftCutActive =
      this.ignitionCutTimer > 0 || (this.isShifting && this.shiftDirection === 1);

    const lcPopMult = isLaunchControlActive
      ? engine.id === 'W-Engine'
        ? 0.45
        : hasTwoStepCut
          ? 1.25
          : 0.35
      : tempPopScale;

    return {
      telemetry: this.getTelemetry(),
      audio: {
        rpm: currentRpm,
        throttle: isLaunchHold ? Math.max(0.55, tcsAudioThrottle) : tcsAudioThrottle,
        load: tcsIntervening ? loadRatio * 0.7 : loadRatio,
        roughness: isLaunchHold ? Math.max(roughness, hasTwoStepCut ? 0.32 : 0.16) : roughness,
        fuelCut: (this.isFuelCut && !isRaceSparkLimiter) || this.ignitionCutTimer > 0,
        sparkCut: audioLaunchCut || isRaceSparkLimiter,
        shiftCut: isShiftCutActive,
        starter: starterStillActive,
        coldStart: coldProgress > 0.05,
        tireSlip: this.tireSlip,
        boost: this.boost,
        overrunPopGain: activeProfile.overrunPopGain * lcPopMult,
      },
      events,
      hapticsActiveRpmRatio:
        this.isStarted && currentRpm <= engine.redline
          ? (currentRpm / engine.redline) * 0.1 * (1.1 - engine.balanceFactor)
          : undefined,
      finalThrottleInput,
    };
  }
}
