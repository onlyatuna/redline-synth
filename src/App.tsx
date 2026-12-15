import React, { useState, useEffect, useRef, useCallback } from 'react';
import { ENGINES } from './data/engines';
import { EngineAudio, AcousticSpace } from './lib/AudioEngine';
import {
  InstrumentCluster,
  CLUSTER_NAME_MAP,
} from './components/InstrumentCluster';
import { Throttle } from './components/Throttle';
import { GearShifter } from './components/GearShifter';
import { EngineSelector } from './components/EngineSelector';
import { TorqueCurveChart } from './components/TorqueCurveChart';
import { AudioScope } from './components/AudioScope';
import { TelemetryBar } from './components/TelemetryBar';
import {
  VehicleSimulation,
  getEngineGears,
  type IgnitionStage,
} from './lib/VehicleSimulation';
import {
  DRIVE_MODES,
  DriveMode,
} from './utils/transmission';
import {
  loadBestRecords,
  loadSettings,
  mergeBestRecord,
  saveBestRecords,
  saveSettings,
  type BestRecords,
  type PersistedSettings,
} from './utils/storage';
import { Power, Vibrate, VibrateOff, Activity, Cpu, Shield } from 'lucide-react';
import { THEME_META, type ClusterTheme } from './theme';

const ENGINE_LIST = Object.values(ENGINES);

export default function App() {
  const initialSettingsRef = useRef<PersistedSettings | null>(null);
  if (!initialSettingsRef.current) {
    initialSettingsRef.current = loadSettings();
  }
  const initial = initialSettingsRef.current;

  const [engineType, setEngineType] = useState(initial.engineType);
  const [gear, setGear] = useState('N');
  const [throttle, setThrottle] = useState(0);
  const [brake, setBrake] = useState(0);
  const [clutchPedal, setClutchPedal] = useState(0);
  const [speed, setSpeed] = useState(0);
  const [rpm, setRpm] = useState(0);
  const [boostBar, setBoostBar] = useState(0);
  const [isFuelCut, setIsFuelCut] = useState(false);
  const [isIgnitionOn, setIsIgnitionOn] = useState(false);
  const [gaugeSweep, setGaugeSweep] = useState(0);
  const [isStarted, setIsStarted] = useState(false);
  const [ignitionStage, setIgnitionStage] = useState<IgnitionStage>('OFF');

  const [hapticsEnabled, setHapticsEnabled] = useState(initial.hapticsEnabled);
  const [autoClutch, setAutoClutch] = useState(initial.autoClutch);
  const [autoTransmission, setAutoTransmission] = useState(initial.autoTransmission);
  const [tcsEnabled, setTcsEnabled] = useState(initial.tcsEnabled);
  const [driveMode, setDriveMode] = useState<DriveMode>(initial.driveMode);
  const [dynoLight, setDynoLight] = useState(initial.dynoLight);

  const [space, setSpace] = useState<AcousticSpace>(initial.space);
  const [exhaustOpen, setExhaustOpen] = useState(initial.exhaustOpen);
  const [reverbMix, setReverbMix] = useState(initial.reverbMix);
  const [turboGain, setTurboGain] = useState(initial.turboGain);
  const [masterVolume, setMasterVolume] = useState(initial.masterVolume);

  const [time0to100, setTime0to100] = useState<number | null>(null);
  const [time0to200, setTime0to200] = useState<number | null>(null);
  const [bestRecords, setBestRecords] = useState<BestRecords>(() => loadBestRecords());
  const [gForce, setGForce] = useState(0);
  const [exhaustTempC, setExhaustTempC] = useState(28);
  const [engineTempC, setEngineTempC] = useState(28);
  const [isLaunchControl, setIsLaunchControl] = useState(false);
  const [isWheelspin, setIsWheelspin] = useState(false);
  const [isTcsActive, setIsTcsActive] = useState(false);
  const [audioError, setAudioError] = useState<string | null>(null);

  const audioRef = useRef<EngineAudio | null>(null);
  const simRef = useRef<VehicleSimulation | null>(null);
  if (!simRef.current) {
    const sim = new VehicleSimulation();
    sim.switchEngine(initial.engineType);
    sim.driveMode = initial.driveMode;
    sim.autoTransmission = initial.autoTransmission;
    sim.autoClutch = initial.autoClutch;
    sim.tcsEnabled = initial.tcsEnabled;
    simRef.current = sim;
  }
  const requestRef = useRef<number | undefined>(undefined);
  const lastTimeRef = useRef(performance.now());

  const isMouseThrottleRef = useRef(false);
  const isMouseBrakeRef = useRef(false);
  const isMouseClutchRef = useRef(false);
  const frameCountRef = useRef(0);

  const keys = useRef<{ w: boolean; s: boolean; c: boolean }>({
    w: false,
    s: false,
    c: false,
  });
  const lastGamepadState = useRef<{ shiftUp: boolean; shiftDown: boolean }>({
    shiftUp: false,
    shiftDown: false,
  });

  const hapticsEnabledRef = useRef(hapticsEnabled);
  const audioSettingsRef = useRef({
    space,
    exhaustOpen,
    reverbMix,
    turboGain,
    masterVolume,
  });

  useEffect(() => { hapticsEnabledRef.current = hapticsEnabled; }, [hapticsEnabled]);
  useEffect(() => {
    audioSettingsRef.current = { space, exhaustOpen, reverbMix, turboGain, masterVolume };
  }, [space, exhaustOpen, reverbMix, turboGain, masterVolume]);
  useEffect(() => { simRef.current!.autoClutch = autoClutch; }, [autoClutch]);
  useEffect(() => { simRef.current!.autoTransmission = autoTransmission; }, [autoTransmission]);
  useEffect(() => { simRef.current!.tcsEnabled = tcsEnabled; }, [tcsEnabled]);
  useEffect(() => { simRef.current!.driveMode = driveMode; }, [driveMode]);

  useEffect(() => {
    saveSettings({
      engineType,
      driveMode,
      autoTransmission,
      autoClutch,
      tcsEnabled,
      hapticsEnabled,
      dynoLight,
      space,
      exhaustOpen,
      reverbMix,
      turboGain,
      masterVolume,
    });
  }, [
    engineType,
    driveMode,
    autoTransmission,
    autoClutch,
    tcsEnabled,
    hapticsEnabled,
    dynoLight,
    space,
    exhaustOpen,
    reverbMix,
    turboGain,
    masterVolume,
  ]);

  useEffect(() => {
    if (time0to100 === null && time0to200 === null) return;
    setBestRecords((prev) => {
      const { next, changed } = mergeBestRecord(prev, engineType, time0to100, time0to200);
      if (changed) {
        saveBestRecords(next);
      }
      return next;
    });
  }, [engineType, time0to100, time0to200]);

  const applyShiftResult = useCallback(
    (res: ReturnType<VehicleSimulation['shift']>) => {
      if (!res) return;
      if (res.upshiftBrap !== undefined) {
        audioRef.current?.triggerUpshiftBrap(res.upshiftBrap);
      }
      const gp = navigator.getGamepads ? navigator.getGamepads()[0] : undefined;
      if (hapticsEnabledRef.current && gp?.vibrationActuator) {
        gp.vibrationActuator.playEffect('dual-rumble', {
          startDelay: 0,
          duration: res.haptic.duration,
          weakMagnitude: res.haptic.weak,
          strongMagnitude: res.haptic.strong,
        });
      }
      setGear(res.gear);
    },
    []
  );

  const handleShift = useCallback(
    (direction: number) => {
      applyShiftResult(simRef.current!.shift(direction));
    },
    [applyShiftResult]
  );

  const handleShiftTo = useCallback(
    (targetGear: string) => {
      applyShiftResult(simRef.current!.shiftTo(targetGear));
    },
    [applyShiftResult]
  );

  const toggleEngine = useCallback(() => {
    const sim = simRef.current!;
    if (sim.isStarted) {
      audioRef.current?.stop();
      sim.turnIgnitionOff();
      setIsStarted(false);
      setIsIgnitionOn(false);
      setIgnitionStage('OFF');
      setGaugeSweep(0);
      return;
    }

    const brakeHeld = keys.current.s || sim.getTelemetry().brake > 0.2;
    if (!sim.isIgnitionOn && !brakeHeld) {
      sim.turnIgnitionOn();
      setIsIgnitionOn(true);
      setIgnitionStage('IGN ON');
      return;
    }

    if (!audioRef.current) {
      audioRef.current = new EngineAudio();
    }
    setAudioError(null);
    const cfg = ENGINES[sim.engineId];
    const { space: s, exhaustOpen: eo, reverbMix: rm, turboGain: tg, masterVolume: mv } =
      audioSettingsRef.current;
    audioRef.current.setSpace(s);
    audioRef.current.setTuning({
      exhaustOpen: eo,
      reverbMix: rm,
      turboGain: tg,
      masterVolume: mv,
    });
    audioRef.current.start(cfg).then((ok) => {
      if (!ok) {
        sim.stopEngine();
        const t = sim.getTelemetry();
        setRpm(t.rpm);
        setIsStarted(false);
        setIsIgnitionOn(t.isIgnitionOn);
        setIgnitionStage(t.ignitionStage);
        setAudioError('Audio engine failed to initialize. Check browser audio permissions or AudioWorklet support.');
      }
    });
    sim.startEngine();
    setRpm(280);
    setIsIgnitionOn(true);
    setIsStarted(true);
    setIgnitionStage('CRANKING');
  }, []);

  // Keyboard input
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.code === 'Space') {
        e.preventDefault();
        if (
          (e.key === 'ArrowUp' || e.key === 'ArrowDown') &&
          document.activeElement instanceof HTMLInputElement &&
          document.activeElement.type === 'range'
        ) {
          document.activeElement.blur();
        }
      }
      if (e.repeat) return;
      const k = e.key.toLowerCase();
      if (k === 'w' || e.key === 'ArrowUp') keys.current.w = true;
      if (k === 's' || e.key === 'ArrowDown') keys.current.s = true;
      if (k === 'c') keys.current.c = true;
      if (e.key === 'Shift') handleShift(1);
      if (e.key === 'Control') handleShift(-1);
      if (k === 'm') {
        setDriveMode((prev) =>
          prev === 'comfort' ? 'sport' : prev === 'sport' ? 'race' : 'comfort'
        );
      }
      if (k === 't') {
        setTcsEnabled((v) => !v);
      }
      if (e.code === 'Space') {
        toggleEngine();
      }
      if (e.key === 'Escape') {
        const sim = simRef.current!;
        if (sim.isIgnitionOn && !sim.isStarted) {
          sim.turnIgnitionOff();
          setIsIgnitionOn(false);
          setIgnitionStage('OFF');
          setGaugeSweep(0);
        }
      }
    };
    const handleKeyUp = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (k === 'w' || e.key === 'ArrowUp') keys.current.w = false;
      if (k === 's' || e.key === 'ArrowDown') keys.current.s = false;
      if (k === 'c') keys.current.c = false;
    };
    const resetInputs = () => {
      keys.current.w = false;
      keys.current.s = false;
      keys.current.c = false;
    };
    const handleVisibilityChange = () => {
      if (document.hidden) resetInputs();
    };
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', resetInputs);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', resetInputs);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [handleShift, toggleEngine]);

  const handleEngineChange = useCallback((newEngine: string) => {
    const sim = simRef.current!;
    setEngineType(newEngine);
    const t = sim.switchEngine(newEngine);
    setSpeed(t.speedKmh);
    setBoostBar(t.boostBar);
    setTime0to100(t.time0to100);
    setTime0to200(t.time0to200);
    setExhaustTempC(t.exhaustTempC);
    setGear(t.gear);
    setRpm(t.rpm);

    if (sim.isStarted && audioRef.current) {
      audioRef.current.switchEngine(ENGINES[newEngine]);
    }
  }, []);

  const handleMouseThrottle = useCallback((val: number) => {
    simRef.current!.setManualThrottle(val);
    setThrottle(val);
  }, []);

  const handleMouseBrake = useCallback((val: number) => {
    simRef.current!.setManualBrake(val);
    setBrake(val);
  }, []);

  const handleMouseThrottleDrag = useCallback((dragging: boolean) => {
    isMouseThrottleRef.current = dragging;
  }, []);

  const handleMouseBrakeDrag = useCallback((dragging: boolean) => {
    isMouseBrakeRef.current = dragging;
  }, []);

  const handleMouseClutch = useCallback((val: number) => {
    simRef.current!.setManualClutch(val);
    setClutchPedal(val);
  }, []);

  const handleMouseClutchDrag = useCallback((dragging: boolean) => {
    isMouseClutchRef.current = dragging;
  }, []);

  const handleExhaustChange = useCallback((val: number) => {
    setExhaustOpen(val);
    audioRef.current?.setTuning({ exhaustOpen: val });
  }, []);

  const handleReverbChange = useCallback((val: number) => {
    setReverbMix(val);
    audioRef.current?.setTuning({ reverbMix: val });
  }, []);

  const handleTurboGainChange = useCallback((val: number) => {
    setTurboGain(val);
    audioRef.current?.setTuning({ turboGain: val });
  }, []);

  const handleMasterVolumeChange = useCallback((val: number) => {
    setMasterVolume(val);
    audioRef.current?.setTuning({ masterVolume: val });
  }, []);

  const handleSpaceChange = useCallback((nextSpace: AcousticSpace) => {
    setSpace(nextSpace);
    audioRef.current?.setSpace(nextSpace);
  }, []);

  // Simulation loop
  const updatePhysics = useCallback(() => {
    const now = performance.now();
    const dt = Math.min((now - lastTimeRef.current) / 1000, 0.1);
    lastTimeRef.current = now;

    const gamepads = navigator.getGamepads ? navigator.getGamepads() : [];
    const gp = gamepads[0];

    if (gp) {
      const shiftUpPressed = gp.buttons[5]?.pressed || gp.buttons[0]?.pressed;
      const shiftDownPressed = gp.buttons[4]?.pressed || gp.buttons[2]?.pressed;
      if (shiftUpPressed && !lastGamepadState.current.shiftUp) handleShift(1);
      if (shiftDownPressed && !lastGamepadState.current.shiftDown) handleShift(-1);
      lastGamepadState.current.shiftUp = !!shiftUpPressed;
      lastGamepadState.current.shiftDown = !!shiftDownPressed;
    }

    const sim = simRef.current!;
    const res = sim.step(dt, now, {
      keyThrottle: keys.current.w,
      keyBrake: keys.current.s,
      keyClutch: keys.current.c,
      gamepadThrottle: gp?.buttons[7]?.value,
      gamepadBrake: gp?.buttons[6]?.value,
      mouseThrottleActive: isMouseThrottleRef.current,
      mouseBrakeActive: isMouseBrakeRef.current,
      mouseClutchActive: isMouseClutchRef.current,
    });

    if (res.events.startupBark !== undefined) {
      audioRef.current?.triggerStartupBark(res.events.startupBark);
    }
    if (res.events.upshiftBrap !== undefined) {
      audioRef.current?.triggerUpshiftBrap(res.events.upshiftBrap);
    }
    if (res.events.shiftClunk !== undefined) {
      audioRef.current?.triggerShiftClunk(res.events.shiftClunk);
    }
    if (res.events.gearChanged !== undefined) {
      setGear(res.events.gearChanged);
    }
    if (res.events.stalled) {
      setIsStarted(false);
      setIgnitionStage('IGN ON');
      audioRef.current?.stop();
    }

    if (hapticsEnabledRef.current && gp?.vibrationActuator) {
      for (const pulse of res.events.hapticPulses) {
        gp.vibrationActuator.playEffect('dual-rumble', {
          startDelay: 0,
          duration: pulse.duration,
          weakMagnitude: pulse.weak,
          strongMagnitude: pulse.strong,
        });
      }
      if (res.hapticsActiveRpmRatio !== undefined) {
        const totalIntensity = Math.min(
          1.0,
          res.hapticsActiveRpmRatio + res.finalThrottleInput * 0.7
        );
        gp.vibrationActuator.playEffect('dual-rumble', {
          startDelay: 0,
          duration: 100,
          weakMagnitude: totalIntensity * 0.3,
          strongMagnitude: totalIntensity * 0.8,
        });
      }
    }

    frameCountRef.current++;
    if (frameCountRef.current % 2 === 0) {
      const t = res.telemetry;
      setRpm(t.rpm);
      setSpeed(t.speedKmh);
      setThrottle(t.throttle);
      setBrake(t.brake);
      setClutchPedal(t.clutch);
      setBoostBar(t.boostBar);
      setIsFuelCut(t.isFuelCut);
      setTime0to100(t.time0to100);
      setTime0to200(t.time0to200);
      setGForce(t.gForce);
      setExhaustTempC(t.exhaustTempC);
      setEngineTempC(t.engineTempC);
      setIsLaunchControl(t.isLaunchControl);
      setIsWheelspin(t.isWheelspin);
      setIsTcsActive(t.isTcsActive);
      setIsIgnitionOn(t.isIgnitionOn);
      setGaugeSweep(t.gaugeSweep);
      setIgnitionStage(t.ignitionStage);
    }

    if (sim.isStarted && audioRef.current) {
      audioRef.current.update(res.audio);
    }

    requestRef.current = requestAnimationFrame(updatePhysics);
  }, [handleShift]);

  useEffect(() => {
    requestRef.current = requestAnimationFrame(updatePhysics);
    return () => {
      if (requestRef.current) cancelAnimationFrame(requestRef.current);
    };
  }, [updatePhysics]);

  useEffect(() => {
    return () => {
      audioRef.current?.dispose();
      audioRef.current = null;
    };
  }, []);

  const currentEngineConfig = ENGINES[engineType];

  const canLaunchHint =
    isStarted &&
    gear === '1' &&
    speed < 5 &&
    driveMode !== 'comfort' &&
    !isLaunchControl;

  const aspirationTag = currentEngineConfig.supercharged
    ? 'SUPERCHARGED'
    : currentEngineConfig.turbo
      ? 'TURBOCHARGED'
      : currentEngineConfig.strokes === 2
        ? '4-ROTOR NA'
        : 'NATURALLY ASPIRATED';

  const ANALOG_THEME_ENGINES = new Set([
    'Boxer-4',
    'Inline-6',
    'V6',
    'V8-Supercharged',
    'Rotary-4',
  ]);
  const clusterTheme: ClusterTheme = dynoLight
    ? 'dyno'
    : ANALOG_THEME_ENGINES.has(engineType)
      ? 'analog'
      : 'motec';
  const palette = THEME_META[clusterTheme];

  return (
    <div
      data-theme={clusterTheme}
      className="min-h-screen cockpit-shell bg-[var(--bg-app)] text-[var(--text-primary)] flex flex-col p-2.5 gap-2 font-mono overflow-x-hidden"
    >
      {/* Header */}
      <header className="w-full max-w-[1600px] mx-auto bg-[var(--bg-panel)] border border-[var(--border-subtle)] rounded-[var(--radius-panel)] px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <div className="flex items-center gap-1.5 shrink-0">
            <span
              className={`w-2 h-2 rounded-full ${
                isStarted ? 'bg-[var(--ok)]' : 'bg-[var(--text-muted)]'
              }`}
            />
            <span className="font-display text-sm font-bold tracking-[0.12em] text-[var(--text-primary)]">
              ENGINE SIM
            </span>
          </div>
          <div className="hidden sm:flex items-center gap-2 pl-2 border-l border-[var(--border-subtle)] min-w-0">
            <span className="text-xs font-bold text-[var(--text-primary)] truncate">
              {currentEngineConfig.name}
            </span>
            <span className="hidden min-[1680px]:inline text-[11px] text-[var(--text-muted)] truncate">
              {currentEngineConfig.referenceCar}
            </span>
          </div>
        </div>

        <TelemetryBar
          engineId={engineType}
          time0to100={time0to100}
          time0to200={time0to200}
          best0to100={bestRecords[engineType]?.best0to100 ?? null}
          best0to200={bestRecords[engineType]?.best0to200 ?? null}
          gForce={gForce}
          exhaustTempC={exhaustTempC}
          isLaunchControl={isLaunchControl}
          isWheelspin={isWheelspin}
          isTcsActive={isTcsActive}
          canLaunchHint={canLaunchHint}
        />

        {/* Controls */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="px-2 py-1 rounded-[var(--radius-control)] bg-[var(--bg-well)] border border-[var(--border-subtle)] text-[10px] font-bold tracking-wider text-[var(--text-secondary)]">
            {CLUSTER_NAME_MAP[engineType] ?? 'CLUSTER'}
          </span>

          <button
            type="button"
            aria-pressed={dynoLight}
            onClick={() => setDynoLight((v) => !v)}
            title="Toggle Light Dyno Lab Finish"
            className={`px-2 py-1 rounded-[var(--radius-control)] text-[10px] font-bold tracking-wider border transition-colors cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:outline-none ${
              dynoLight
                ? 'bg-[var(--text-primary)] text-[var(--bg-app)] border-transparent'
                : 'bg-[var(--bg-well)] text-[var(--text-muted)] border-[var(--border-subtle)] hover:text-[var(--text-primary)]'
            }`}
          >
            DYNO
          </button>

          <div
            className="grid grid-cols-3 gap-0.5 bg-[var(--bg-well)] p-0.5 rounded-[var(--radius-control)] border border-[var(--border-subtle)]"
            role="group"
            aria-label="Drive Mode"
          >
            {(['comfort', 'sport', 'race'] as DriveMode[]).map((mode) => {
              const active = driveMode === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setDriveMode(mode)}
                  className={`px-2 py-1 rounded-[var(--radius-control)] text-[10px] font-bold tracking-wider transition-colors cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:outline-none ${
                    active
                      ? mode === 'race'
                        ? 'bg-[var(--danger)] text-white'
                        : mode === 'sport'
                          ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                          : 'bg-[var(--ok)] text-black'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {DRIVE_MODES[mode].label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            aria-pressed={autoTransmission}
            onClick={() => setAutoTransmission((v) => !v)}
            title="Toggle Auto / Manual Gearbox"
            className={`w-[76px] justify-center px-2 py-1 rounded-[var(--radius-control)] text-[10px] font-bold tracking-wider border transition-colors cursor-pointer flex items-center gap-1 focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:outline-none ${
              autoTransmission
                ? 'bg-[var(--bg-control)] text-[var(--text-primary)] border-[var(--border-strong)]'
                : 'bg-[var(--bg-well)] text-[var(--text-muted)] border-[var(--border-subtle)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Cpu size={12} />
            <span>{autoTransmission ? 'AUTO' : 'MANUAL'}</span>
          </button>

          <button
            type="button"
            aria-pressed={autoClutch}
            onClick={() => setAutoClutch((v) => !v)}
            title="Toggle Auto Clutch Assist"
            className={`px-2 py-1 rounded-[var(--radius-control)] text-[10px] font-bold tracking-wider border transition-colors cursor-pointer flex items-center gap-1 focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:outline-none ${
              autoClutch
                ? 'bg-[var(--bg-control)] text-[var(--text-primary)] border-[var(--border-strong)]'
                : 'bg-[var(--bg-well)] text-[var(--text-muted)] border-[var(--border-subtle)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Activity size={12} />
            <span>CLUTCH</span>
          </button>

          <button
            type="button"
            aria-pressed={tcsEnabled}
            onClick={() => setTcsEnabled((v) => !v)}
            title="Toggle Traction Control (T)"
            className={`min-w-[88px] whitespace-nowrap justify-center px-2 py-1 rounded-[var(--radius-control)] text-[10px] font-bold tracking-wider border transition-colors cursor-pointer flex items-center gap-1 focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:outline-none ${
              tcsEnabled
                ? isTcsActive
                  ? 'bg-[var(--warn)]/20 text-[var(--warn)] border-[var(--warn)]/60 animate-pulse'
                  : 'bg-[var(--bg-well)] text-[var(--text-primary)] border-[var(--border-subtle)]'
                : 'bg-[var(--danger)]/15 text-[var(--danger)] border-[var(--danger)]/60'
            }`}
          >
            <Shield size={12} className="shrink-0" />
            <span>{tcsEnabled ? 'TCS' : 'TCS OFF'}</span>
          </button>

          <button
            type="button"
            aria-pressed={hapticsEnabled}
            onClick={() => setHapticsEnabled((v) => !v)}
            title="Toggle Gamepad Haptics"
            className={`p-1.5 rounded-[var(--radius-control)] border transition-colors cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:outline-none ${
              hapticsEnabled
                ? 'bg-[var(--bg-control)] text-[var(--text-primary)] border-[var(--border-strong)]'
                : 'bg-[var(--bg-well)] text-[var(--text-muted)] border-[var(--border-subtle)] hover:text-[var(--text-primary)]'
            }`}
          >
            {hapticsEnabled ? <Vibrate size={13} /> : <VibrateOff size={13} />}
          </button>
        </div>
      </header>

      {audioError && (
        <div
          role="alert"
          className="w-full max-w-[1600px] mx-auto bg-[var(--danger)]/15 border border-[var(--danger)]/60 text-[var(--danger)] rounded-[var(--radius-control)] px-3 py-1.5 flex items-center justify-between gap-2 text-xs shrink-0"
        >
          <span>{audioError}</span>
          <button
            type="button"
            onClick={() => setAudioError(null)}
            className="px-2 py-0.5 rounded-[var(--radius-control)] bg-[var(--danger)]/20 hover:bg-[var(--danger)]/30 font-bold text-[10px] cursor-pointer"
          >
            DISMISS
          </button>
        </div>
      )}

      <div className="w-full max-w-[1600px] mx-auto flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[224px_1fr] 2xl:grid-cols-[260px_1fr] gap-2.5">
        {/* Engine list */}
        <aside className="bg-[var(--bg-panel)] border border-[var(--border-subtle)] rounded-[var(--radius-panel)] p-3 flex flex-col min-h-0 max-h-[340px] lg:max-h-none">
          <EngineSelector
            currentEngine={engineType}
            engines={ENGINE_LIST}
            onChange={handleEngineChange}
          />
        </aside>

        <main className="flex flex-col gap-2.5 min-h-0">
          <section className="flex-1 min-h-0 bg-[var(--bg-panel)] border border-[var(--border-subtle)] rounded-[var(--radius-panel)] p-3 2xl:p-4 flex flex-col xl:flex-row items-center justify-around gap-3 2xl:gap-4">
            {/* Ignition and shifter */}
            <div className="flex flex-row xl:flex-col items-center gap-4">
              <div className="flex flex-col items-center gap-1.5">
                <button
                  type="button"
                  aria-pressed={isStarted || isIgnitionOn}
                  onClick={toggleEngine}
                  title="Tap: Ignition ON -> Start (Hold Brake: Direct Start) [Space]"
                  className={`w-16 h-16 rounded-full flex flex-col items-center justify-center transition-colors cursor-pointer border-2 focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:outline-none ${
                    ignitionStage === 'CRANKING'
                      ? 'bg-[var(--accent)]/85 text-[var(--accent-fg)] border-[var(--accent)] animate-pulse'
                      : isStarted
                        ? 'bg-[var(--accent)] text-[var(--accent-fg)] border-[var(--border-strong)]'
                        : isIgnitionOn
                          ? 'bg-[var(--bg-well)] text-[var(--warn)] border-[var(--warn)] animate-pulse'
                          : 'bg-[var(--bg-well)] text-[var(--danger)] border-[var(--danger)]/70 hover:border-[var(--danger)]'
                  }`}
                >
                  <Power size={20} strokeWidth={isStarted || isIgnitionOn ? 2.75 : 2.25} />
                  <span className="text-[8px] font-bold tracking-widest mt-0.5">
                    {ignitionStage === 'CRANKING'
                      ? 'CRANK'
                      : isStarted
                        ? 'STOP'
                        : isIgnitionOn
                          ? 'START'
                          : 'IGN'}
                  </span>
                </button>
                <span
                  className={`text-[10px] font-bold tracking-wider ${
                    ignitionStage === 'COLD START' || ignitionStage === 'IGN ON'
                      ? 'text-[var(--warn)]'
                      : ignitionStage === 'CRANKING'
                        ? 'text-[var(--accent)]'
                        : isStarted
                          ? 'text-[var(--ok)]'
                          : 'text-[var(--text-muted)]'
                  }`}
                >
                  {ignitionStage}
                </span>
              </div>

              <GearShifter
                currentGear={gear}
                gears={getEngineGears(engineType)}
                onChange={handleShiftTo}
              />
            </div>

            {/* Instrument cluster */}
            <div className="min-w-0 flex-1 flex items-center justify-center">
              <InstrumentCluster
                engineId={engineType}
                rpm={rpm}
                speed={speed}
                redline={currentEngineConfig.redline}
                balanceFactor={currentEngineConfig.balanceFactor}
                gear={gear}
                isFuelCut={isFuelCut}
                isTurbo={currentEngineConfig.turbo || Boolean(currentEngineConfig.supercharged)}
                boostBar={boostBar}
                exhaustTempC={exhaustTempC}
                gForce={gForce}
                aspirationTag={aspirationTag}
                theme={clusterTheme}
                isPowerOn={isIgnitionOn || isStarted}
                gaugeSweep={gaugeSweep}
                engineTempC={engineTempC}
                autoTransmission={autoTransmission}
              />
            </div>

            {/* Pedals */}
            <div className="flex items-end gap-3.5">
              <Throttle
                value={clutchPedal}
                onChange={handleMouseClutch}
                onDragChange={handleMouseClutchDrag}
                label="Clutch"
                accentColor={palette.clutchColor}
                keyHint="C"
                biteZone
                widthClass="w-10"
              />

              <Throttle
                value={brake}
                onChange={handleMouseBrake}
                onDragChange={handleMouseBrakeDrag}
                label="Brake"
                accentColor={palette.brakeColor}
                keyHint="S / ↓"
              />

              <Throttle
                value={throttle}
                onChange={handleMouseThrottle}
                onDragChange={handleMouseThrottleDrag}
                label="Throttle"
                accentColor={palette.throttleColor}
                keyHint="W / ↑"
              />
            </div>
          </section>

          <section className="grid grid-cols-1 xl:grid-cols-2 gap-2.5 h-auto xl:h-[200px] 2xl:h-[225px] shrink-0">
            <AudioScope
              audioRef={audioRef}
              isStarted={isStarted}
              isTurbo={currentEngineConfig.turbo}
              isSupercharged={Boolean(currentEngineConfig.supercharged)}
              space={space}
              exhaustOpen={exhaustOpen}
              reverbMix={reverbMix}
              turboGain={turboGain}
              masterVolume={masterVolume}
              theme={clusterTheme}
              onSpaceChange={handleSpaceChange}
              onExhaustChange={handleExhaustChange}
              onReverbChange={handleReverbChange}
              onTurboGainChange={handleTurboGainChange}
              onMasterVolumeChange={handleMasterVolumeChange}
            />

            <TorqueCurveChart
              engineType={engineType}
              currentRpm={Math.round(rpm / 50) * 50}
              theme={clusterTheme}
            />
          </section>
        </main>
      </div>

      {/* Footer */}
      <footer className="w-full max-w-[1600px] mx-auto shrink-0 pt-0.5 flex flex-col items-center gap-1 text-[11px] text-[var(--text-muted)]">
        <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-1">
          <span className="flex items-center gap-1.5">
            <kbd className="px-1.5 py-0.5 rounded-[var(--radius-control)] bg-[var(--bg-panel)] border border-[var(--border-subtle)] text-[var(--text-primary)] text-[10px]">
              SPACE
            </kbd>
            Ign / Start
          </span>
          <span className="flex items-center gap-1.5">
            <kbd className="px-1.5 py-0.5 rounded-[var(--radius-control)] bg-[var(--bg-panel)] border border-[var(--border-subtle)] text-[var(--text-primary)] text-[10px]">
              W / ↑
            </kbd>
            Gas
          </span>
          <span className="flex items-center gap-1.5">
            <kbd className="px-1.5 py-0.5 rounded-[var(--radius-control)] bg-[var(--bg-panel)] border border-[var(--border-subtle)] text-[var(--danger)] text-[10px]">
              S / ↓
            </kbd>
            Brake
          </span>
          <span className="flex items-center gap-1.5">
            <kbd className="px-1.5 py-0.5 rounded-[var(--radius-control)] bg-[var(--bg-panel)] border border-[var(--border-subtle)] text-[var(--text-primary)] text-[10px]">
              C
            </kbd>
            Clutch
          </span>
          <span className="flex items-center gap-1.5">
            <kbd className="px-1.5 py-0.5 rounded-[var(--radius-control)] bg-[var(--bg-panel)] border border-[var(--border-subtle)] text-[var(--text-primary)] text-[10px]">
              SHIFT / CTRL
            </kbd>
            Shift
          </span>
          <span className="flex items-center gap-1.5">
            <kbd className="px-1.5 py-0.5 rounded-[var(--radius-control)] bg-[var(--bg-panel)] border border-[var(--border-subtle)] text-[var(--text-primary)] text-[10px]">
              M
            </kbd>
            Mode
          </span>
          <span className="flex items-center gap-1.5">
            <kbd className="px-1.5 py-0.5 rounded-[var(--radius-control)] bg-[var(--bg-panel)] border border-[var(--border-subtle)] text-[var(--text-primary)] text-[10px]">
              T
            </kbd>
            TCS
          </span>
          <span className="flex items-center gap-1.5">
            <kbd className="px-1.5 py-0.5 rounded-[var(--radius-control)] bg-[var(--bg-panel)] border border-[var(--warn)]/40 text-[var(--warn)] text-[10px]">
              1ST + S + W
            </kbd>
            Launch Control
          </span>
        </div>
        <p className="text-[10px] text-[var(--text-muted)]/75 text-center leading-tight">
          Vehicle &amp; engine names are trademarks of their respective owners, used for acoustic reference only; all audio is synthesized procedurally.
        </p>
      </footer>
    </div>
  );
}
