import React, { useState } from 'react';
import { ENGINES } from '../../data/engines';
import { THEME_META } from '../../theme';
import { calculateMetricPs, getEgtStatus, interpolateTorqueCurve } from '../../utils/engineUtils';
import { buildMinorTicks, useSpringNeedle, type ClusterProps } from './shared';

// Twin-TFT analog-center cluster
export function FerrariTwinTftCluster({
  engineId,
  rpm,
  speed,
  redline,
  balanceFactor,
  gear,
  isFuelCut,
  exhaustTempC,
  gForce,
  theme,
}: ClusterProps) {
  const palette = THEME_META[theme];
  const is812 = engineId === 'V12';
  const maxRpm = 10000;
  const startAngle = 225;
  const angleRange = 270;

  // Central dial face palette
  const faceBg = is812 ? '#b91c1c' : '#eab308';
  const tickColor = is812 ? '#ffffff' : '#111114';
  const needleColor = is812 ? '#facc15' : '#dc2626';
  const redZoneColor = is812 ? '#fef08a' : '#dc2626';

  const rpmNeedleRef = useSpringNeedle(
    rpm,
    maxRpm,
    redline,
    balanceFactor,
    startAngle,
    angleRange,
    true
  );

  const ticks = [0, 1000, 2000, 3000, 4000, 5000, 6000, 7000, 8000, 9000, 10000];
  const minorTicks = buildMinorTicks(0, 10000, 1000, 4);
  const rpmToAngle = (r: number) =>
    startAngle + (Math.min(Math.max(r, 0), maxRpm) / maxRpm) * angleRange;

  const ferrariLeds = [0.74, 0.8, 0.86, 0.92, 0.97];
  const rpmRatio = rpm / redline;

  return (
    <div className="cluster-housing flex flex-col items-center gap-2">
      {/* Shift LED strip */}
      <div className="flex items-center gap-2.5 px-3.5 py-1.5 rounded-full bg-[var(--bg-well)] border border-[var(--border-subtle)] shadow-inner">
        <span className="text-[8px] font-bold tracking-widest text-[var(--text-muted)] mr-0.5">
          {is812 ? '812' : '458'}
        </span>
        {ferrariLeds.map((thr, idx) => {
          const lit = rpmRatio >= thr;
          const archY = [3, 1, 0, 1, 3][idx];
          return (
            <div
              key={idx}
              className={`w-3 h-2 rounded-full transition-colors duration-75 ${
                isFuelCut && idx >= 3 ? 'animate-pulse' : ''
              }`}
              style={{
                transform: `translateY(${archY}px)`,
                backgroundColor: lit ? '#ef4444' : palette.ledOff,
                boxShadow: lit ? '0 0 6px #ef4444' : 'none',
              }}
            />
          );
        })}
      </div>

      <div className="flex flex-wrap sm:flex-nowrap items-center justify-center gap-3">
        {/* Left display */}
        <div
          className="flex order-2 sm:order-1 flex-col justify-between w-32 sm:w-36 h-36 sm:h-44 2xl:w-44 2xl:h-56 rounded-[var(--radius-panel)] border p-3"
          style={{
            backgroundColor: palette.scopeBg,
            borderColor: 'var(--border-strong)',
          }}
        >
          <div>
            <div className="text-[8px] uppercase tracking-widest text-[var(--text-muted)]">
              VDA · EGT
            </div>
            <div
              className="font-display text-3xl font-bold tabular-nums leading-tight"
              style={{
                color: (() => {
                  const st = getEgtStatus(exhaustTempC, ENGINES[engineId]);
                  return st === 'danger'
                    ? palette.redline
                    : st === 'warn'
                      ? 'var(--warn)'
                      : 'var(--text-primary)';
                })(),
              }}
            >
              {Math.round(exhaustTempC)}°C
            </div>
            <div className="text-[9px] text-[var(--text-muted)]">EXHAUST</div>
          </div>
          <div className="pt-1.5 border-t border-[var(--border-subtle)] flex justify-between items-baseline">
            <span className="text-[8px] text-[var(--text-muted)]">ACCEL</span>
            <span className="text-xs font-bold tabular-nums text-[var(--text-primary)]">
              {gForce >= 0 ? '+' : ''}
              {gForce.toFixed(2)}G
            </span>
          </div>
        </div>

        {/* Center tachometer */}
        <div className="basis-full sm:basis-auto flex justify-center order-1 sm:order-2">
          <div
            className="relative w-56 h-56 sm:w-60 sm:h-60 xl:w-68 xl:h-68 2xl:w-80 2xl:h-80 rounded-full border-4 flex items-center justify-center dial-bezel"
            style={{
              background: is812
                ? 'radial-gradient(circle at 50% 45%, #dc2626 0%, #991b1b 78%, #691010 100%)'
                : 'radial-gradient(circle at 50% 45%, #facc15 0%, #eab308 74%, #a16207 100%)',
              borderColor: '#27272e',
            }}
          >
          <svg className="absolute inset-0 w-full h-full" viewBox="0 0 200 200">
            <circle cx="100" cy="100" r="95" fill="none" stroke={tickColor} strokeOpacity="0.18" strokeWidth="0.8" />
            {minorTicks.map(({ value, isHalf }) => {
              const isRed = value >= redline;
              const rad = ((rpmToAngle(value) - 90) * Math.PI) / 180;
              const rIn = isHalf ? 85 : 88;
              return (
                <line
                  key={`fer-m-${value}`}
                  x1={100 + Math.cos(rad) * rIn}
                  y1={100 + Math.sin(rad) * rIn}
                  x2={100 + Math.cos(rad) * 93}
                  y2={100 + Math.sin(rad) * 93}
                  stroke={isRed ? redZoneColor : tickColor}
                  strokeOpacity={isHalf ? 0.72 : 0.45}
                  strokeWidth={isHalf ? 1.2 : 0.8}
                />
              );
            })}
            {ticks.map((tick) => {
              const isRed = tick >= redline;
              const rad = ((rpmToAngle(tick) - 90) * Math.PI) / 180;
              return (
                <g key={`fer-${tick}`}>
                  <line
                    x1={100 + Math.cos(rad) * 82}
                    y1={100 + Math.sin(rad) * 82}
                    x2={100 + Math.cos(rad) * 93}
                    y2={100 + Math.sin(rad) * 93}
                    stroke={isRed ? redZoneColor : tickColor}
                    strokeWidth={2.2}
                  />
                  <text
                    x={100 + Math.cos(rad) * 65}
                    y={100 + Math.sin(rad) * 65}
                    fill={isRed ? redZoneColor : tickColor}
                    fontSize="11"
                    fontWeight="700"
                    fontFamily="var(--font-mono)"
                    textAnchor="middle"
                    dominantBaseline="middle"
                  >
                    {tick / 1000}
                  </text>
                </g>
              );
            })}
            <path
              d={`M ${100 + Math.cos(((rpmToAngle(redline) - 90) * Math.PI) / 180) * 88} ${100 + Math.sin(((rpmToAngle(redline) - 90) * Math.PI) / 180) * 88} A 88 88 0 0 1 ${100 + Math.cos(((rpmToAngle(maxRpm) - 90) * Math.PI) / 180) * 88} ${100 + Math.sin(((rpmToAngle(maxRpm) - 90) * Math.PI) / 180) * 88}`}
              fill="none"
              stroke={redZoneColor}
              strokeWidth="5"
            />
          </svg>

          <div
            ref={rpmNeedleRef}
            className="absolute w-1.5 rounded-t-sm cluster-needle"
            style={{
              backgroundColor: needleColor,
              color: needleColor,
              left: 'calc(50% - 3px)',
              transform: `rotate(${startAngle}deg)`,
              zIndex: 5,
            }}
          />
          <div
            className="absolute w-8 h-8 rounded-full border-2 z-10 needle-cap"
            style={{ borderColor: '#3f3f46' }}
          />
          <div className="dial-glass" />
          <div
            className="absolute bottom-7 px-2 py-0.5 rounded-[2px] text-[10px] font-mono font-bold tabular-nums"
            style={{ backgroundColor: '#111114', color: '#f4f4f5' }}
          >
            {Math.floor(rpm).toString().padStart(4, '0')}
          </div>
          </div>
        </div>

        {/* Right display */}
        <div
          className="flex order-3 flex-col justify-between w-32 sm:w-36 h-36 sm:h-44 2xl:w-44 2xl:h-56 rounded-[var(--radius-panel)] border p-3"
          style={{
            backgroundColor: palette.scopeBg,
            borderColor: 'var(--border-strong)',
          }}
        >
          <div className="flex flex-col items-center">
            <span className="text-[8px] uppercase tracking-widest text-[var(--text-muted)]">
              7-DCT Gear
            </span>
            <span
              className="font-display text-5xl font-bold leading-none tabular-nums mt-1"
              style={{ color: gear === 'N' ? palette.shiftMid : faceBg }}
            >
              {gear}
            </span>
          </div>
          <div className="pt-1.5 border-t border-[var(--border-subtle)] flex justify-between items-baseline">
            <span className="text-[8px] text-[var(--text-muted)]">SPEED</span>
            <span className="text-xs font-bold tabular-nums text-[var(--text-primary)]">
              {Math.round(speed)} KM/H
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

// Center-speedometer twin-TFT cluster
export function Chiron500Cluster({
  rpm,
  speed,
  redline,
  gear,
  isFuelCut,
  boostBar,
  exhaustTempC,
  theme,
}: ClusterProps) {
  const palette = THEME_META[theme];
  const isDyno = theme === 'dyno';
  const startAngle = 225;
  const angleRange = 270;
  const speedMax = 500;
  const speedToNorm = (s: number) => {
    const clamped = Math.min(Math.max(s, 0), speedMax);
    return clamped <= 200 ? (clamped / 200) * 0.5 : 0.5 + ((clamped - 200) / 300) * 0.5;
  };

  const speedNeedleRef = useSpringNeedle(
    speedToNorm(speed) * speedMax,
    speedMax,
    speedMax,
    1,
    startAngle,
    angleRange,
    false
  );
  const speedTicks = [0, 40, 80, 120, 160, 200, 250, 300, 350, 400, 450, 500];
  const speedMinorTicks = [
    ...buildMinorTicks(0, 200, 40, 4),
    ...buildMinorTicks(200, 500, 50, 5),
  ];
  const rpmPct = Math.min(100, (rpm / redline) * 100);
  const w16Curve = ENGINES['W-Engine']?.torqueCurve ?? [];
  const livePs = Math.round(
    calculateMetricPs(
      interpolateTorqueCurve(w16Curve, rpm) * Math.min(1, 0.08 + boostBar / 1.85),
      rpm
    )
  );

  return (
    <div className="cluster-housing flex flex-wrap sm:flex-nowrap items-center justify-center gap-3">
      {/* Left display */}
      <div
        className="flex order-2 sm:order-1 flex-col justify-between w-32 sm:w-36 h-36 sm:h-44 2xl:h-48 rounded-[var(--radius-panel)] border p-2.5"
        style={{
          backgroundColor: palette.scopeBg,
          borderColor: 'var(--border-strong)',
        }}
      >
        <div className="flex items-center justify-between">
          <span className="text-[8px] uppercase tracking-widest text-[var(--text-muted)]">
            W16 RPM
          </span>
          <span
            className="text-xs font-bold tabular-nums"
            style={{ color: isFuelCut ? palette.redline : 'var(--text-primary)' }}
          >
            {Math.floor(rpm)}
          </span>
        </div>
        <div className="w-full h-2 bg-[var(--bg-well)] rounded-[2px] overflow-hidden border border-[var(--border-subtle)]">
          <div
            className="h-full transition-all duration-75"
            style={{
              width: `${rpmPct}%`,
              backgroundColor: rpm >= redline * 0.9 ? palette.redline : '#38bdf8',
            }}
          />
        </div>
        <div className="flex items-baseline justify-between pt-2 border-t border-[var(--border-subtle)]">
          <span className="text-[9px] text-[var(--text-muted)]">GEAR</span>
          <span className="font-display text-4xl font-bold leading-none text-[var(--text-primary)]">
            {gear}
          </span>
        </div>
      </div>

      {/* Center speedometer */}
      <div className="basis-full sm:basis-auto flex justify-center order-1 sm:order-2">
        <div
          className="relative w-60 h-60 xl:w-68 xl:h-68 2xl:w-80 2xl:h-80 rounded-full border-4 flex items-center justify-center dial-bezel"
          style={{
            background: isDyno
              ? 'radial-gradient(circle at 50% 45%, #ffffff 0%, #e5e7eb 100%)'
              : 'radial-gradient(circle at 50% 45%, #161a22 0%, #090b0f 75%, #050608 100%)',
            borderColor: isDyno ? '#9ca3af' : '#64748b',
          }}
        >
        <svg className="absolute inset-0 w-full h-full" viewBox="0 0 200 200">
          <circle cx="100" cy="100" r="95" fill="none" stroke={palette.tickMinor} strokeOpacity="0.25" strokeWidth="0.8" />
          {speedMinorTicks.map(({ value }) => {
            const rad = (((startAngle + speedToNorm(value) * angleRange) - 90) * Math.PI) / 180;
            return (
              <line
                key={`ch-m-${value}`}
                x1={100 + Math.cos(rad) * 88}
                y1={100 + Math.sin(rad) * 88}
                x2={100 + Math.cos(rad) * 93}
                y2={100 + Math.sin(rad) * 93}
                stroke={value >= 400 ? '#38bdf8' : palette.tickMinor}
                strokeOpacity="0.55"
                strokeWidth="0.9"
              />
            );
          })}
          {speedTicks.map((s) => {
            const rad = (((startAngle + speedToNorm(s) * angleRange) - 90) * Math.PI) / 180;
            return (
              <g key={`ch-${s}`}>
                <line
                  x1={100 + Math.cos(rad) * 82}
                  y1={100 + Math.sin(rad) * 82}
                  x2={100 + Math.cos(rad) * 93}
                  y2={100 + Math.sin(rad) * 93}
                  stroke={s >= 400 ? '#38bdf8' : palette.tickMajor}
                  strokeWidth={2}
                />
                <text
                  x={100 + Math.cos(rad) * 64}
                  y={100 + Math.sin(rad) * 64}
                  fill={s >= 400 ? '#38bdf8' : palette.tickText}
                  fontSize="9"
                  fontWeight="700"
                  fontFamily="var(--font-mono)"
                  textAnchor="middle"
                  dominantBaseline="middle"
                >
                  {s}
                </text>
              </g>
            );
          })}
        </svg>
        <div
          ref={speedNeedleRef}
          className="absolute w-1 rounded-t-sm cluster-needle"
          style={{
            backgroundColor: '#38bdf8',
            color: '#38bdf8',
            left: 'calc(50% - 2px)',
            transform: `rotate(${startAngle}deg)`,
            zIndex: 5,
          }}
        />
        <div
          className="absolute w-8 h-8 rounded-full border-2 z-10 flex items-center justify-center needle-cap"
          style={{ borderColor: '#64748b' }}
        >
          <span className="text-[7px] font-bold text-[var(--text-muted)]">W16</span>
        </div>
        <div className="dial-glass" />
        <div className="absolute bottom-7 flex flex-col items-center">
          <span className="font-display text-lg font-bold tabular-nums text-[var(--text-primary)] leading-none">
            {Math.round(speed)}
          </span>
          <span className="text-[8px] font-mono text-[var(--text-muted)]">KM/H · 500 MAX</span>
        </div>
        </div>
      </div>

      {/* Right display */}
      <div
        className="flex order-3 flex-col justify-between w-32 sm:w-36 h-36 sm:h-44 2xl:h-48 rounded-[var(--radius-panel)] border p-2.5"
        style={{
          backgroundColor: palette.scopeBg,
          borderColor: 'var(--border-strong)',
        }}
      >
        <div>
          <div className="text-[8px] uppercase tracking-widest text-[var(--text-muted)]">
            Quad-Turbo
          </div>
          <div className="font-display text-2xl font-bold tabular-nums text-[var(--text-primary)] mt-0.5">
            {boostBar.toFixed(2)}
            <span className="text-[10px] text-[var(--text-muted)] ml-0.5">BAR</span>
          </div>
          <div className="w-full h-1.5 bg-[var(--bg-well)] rounded-[2px] overflow-hidden border border-[var(--border-subtle)] mt-1.5">
            <div
              className="h-full transition-all duration-75"
              style={{
                width: `${Math.min(100, Math.max(0, (boostBar / 1.85) * 100))}%`,
                backgroundColor: '#38bdf8',
              }}
            />
          </div>
        </div>
        <div className="pt-1.5 border-t border-[var(--border-subtle)] flex flex-col gap-1">
          <div className="flex justify-between items-baseline">
            <span className="text-[8px] text-[var(--text-muted)]">OUTPUT</span>
            <span className="text-xs font-bold tabular-nums text-[#38bdf8]">
              {livePs} PS
            </span>
          </div>
          <div className="flex justify-between items-baseline">
            <span className="text-[8px] text-[var(--text-muted)]">EGT</span>
            <span className="text-xs font-bold tabular-nums text-[var(--text-primary)]">
              {Math.round(exhaustTempC)}°C
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

// Single-ring digital cluster
export function LfaRingCluster({
  rpm,
  speed,
  redline,
  balanceFactor,
  gear,
  isFuelCut,
  exhaustTempC,
  gForce,
  theme,
}: ClusterProps) {
  const palette = THEME_META[theme];
  const [ringShifted, setRingShifted] = useState(false);
  const maxRpm = 10000;
  const startAngle = 225;
  const angleRange = 270;
  const rpmRatio = rpm / redline;
  const isRedAlert = rpmRatio >= 0.92;

  const lfaNeedleRef = useSpringNeedle(
    rpm,
    maxRpm,
    redline,
    balanceFactor,
    startAngle,
    angleRange,
    true,
    true
  );

  const majorTicks = [0, 1000, 2000, 3000, 4000, 5000, 6000, 7000, 8000, 9000, 10000];
  const minorTicks = buildMinorTicks(0, 10000, 1000, 4);
  const rpmToAngle = (r: number) =>
    startAngle + (Math.min(Math.max(r, 0), maxRpm) / maxRpm) * angleRange;

  const sweepRadius = 88;
  const sweepCirc = 2 * Math.PI * sweepRadius;
  const activeSweepLen = (Math.min(Math.max(rpm, 0), maxRpm) / maxRpm) * (sweepCirc * 0.75);

  return (
    <div className="cluster-housing flex flex-wrap sm:flex-nowrap items-center justify-center gap-3 overflow-hidden">
      <div
        className={`flex order-2 sm:order-1 flex-col justify-between rounded-[var(--radius-panel)] border p-3 transition-all duration-300 ease-out ${
          ringShifted
            ? 'w-32 sm:w-52 h-36 sm:h-48 2xl:w-60 2xl:h-56'
            : 'w-32 sm:w-36 h-36 sm:h-44 2xl:w-44 2xl:h-56'
        }`}
        style={{ backgroundColor: 'var(--bg-well)', borderColor: 'var(--border-subtle)' }}
      >
        <div>
          <div className="flex items-center justify-between gap-1">
            <span className="text-[9px] uppercase tracking-widest text-[var(--text-muted)]">
              Speed
            </span>
            <button
              type="button"
              aria-pressed={ringShifted}
              onClick={() => setRingShifted((v) => !v)}
              title="Slide LFA Ring"
              className={`hidden sm:inline-flex px-1.5 py-0.5 rounded-[2px] text-[8px] font-bold tracking-wider border cursor-pointer transition-colors ${
                ringShifted
                  ? 'bg-[var(--accent)] text-[var(--accent-fg)] border-transparent'
                  : 'bg-[var(--bg-control)] text-[var(--text-muted)] border-[var(--border-subtle)] hover:text-[var(--text-primary)]'
              }`}
            >
              RING
            </button>
          </div>
          <div className="font-display text-3xl font-bold tabular-nums text-[var(--text-primary)] leading-tight">
            {Math.round(speed)}
          </div>
          <div className="text-[9px] text-[var(--text-muted)]">KM/H</div>
        </div>
        {ringShifted && (
          <div className="hidden sm:grid grid-cols-2 gap-2 pt-2 border-t border-[var(--border-subtle)]">
            <div>
              <div className="text-[8px] text-[var(--text-muted)]">G-FORCE</div>
              <div className="text-xs font-bold tabular-nums text-[var(--text-primary)]">
                {gForce >= 0 ? '+' : ''}
                {gForce.toFixed(2)}G
              </div>
            </div>
            <div>
              <div className="text-[8px] text-[var(--text-muted)]">EGT</div>
              <div
                className="text-xs font-bold tabular-nums"
                style={{
                color: (() => {
                  const st = getEgtStatus(exhaustTempC, ENGINES['V10']);
                  return st === 'danger'
                    ? palette.redline
                    : st === 'warn'
                      ? 'var(--warn)'
                      : 'var(--text-primary)';
                })(),
              }}
              >
                {Math.round(exhaustTempC)}°C
              </div>
            </div>
          </div>
        )}
        <div className="pt-2 border-t border-[var(--border-subtle)]">
          <div className="text-[9px] uppercase tracking-widest text-[var(--text-muted)]">RPM</div>
          <div
            className="text-sm font-bold tabular-nums"
            style={{ color: isFuelCut ? palette.redline : 'var(--text-primary)' }}
          >
            {Math.floor(rpm).toString().padStart(4, '0')}
          </div>
        </div>
      </div>

      <div className="basis-full sm:basis-auto flex justify-center order-1 sm:order-2 transition-transform duration-300 ease-out">
        <div
          className="relative w-56 h-56 sm:w-60 sm:h-60 xl:w-68 xl:h-68 2xl:w-80 2xl:h-80 rounded-full border-4 flex items-center justify-center transition-colors duration-100 dial-bezel"
          style={{
            backgroundColor: palette.dialBg,
            borderColor: isRedAlert ? palette.redline : palette.dialRing,
            boxShadow: isRedAlert ? `0 0 18px ${palette.redline}55` : undefined,
          }}
        >
        <svg className="absolute inset-0 w-full h-full" viewBox="0 0 200 200">
          <circle cx="100" cy="100" r="95" fill="none" stroke={palette.tickMinor} strokeOpacity="0.22" strokeWidth="0.8" />
          <circle
            cx="100"
            cy="100"
            r={sweepRadius}
            fill="none"
            stroke={palette.ledOff}
            strokeWidth="8"
            strokeDasharray={`${sweepCirc * 0.75} ${sweepCirc}`}
            transform="rotate(135 100 100)"
          />
          <circle
            cx="100"
            cy="100"
            r={sweepRadius}
            fill="none"
            stroke={isRedAlert ? palette.redline : palette.needle}
            strokeWidth="8"
            strokeDasharray={`${activeSweepLen} ${sweepCirc}`}
            transform="rotate(135 100 100)"
          />
          {minorTicks.map(({ value, isHalf }) => {
            const isRed = value >= redline;
            const rad = ((rpmToAngle(value) - 90) * Math.PI) / 180;
            const rIn = isHalf ? 83 : 86;
            return (
              <line
                key={`lfa-m-${value}`}
                x1={100 + Math.cos(rad) * rIn}
                y1={100 + Math.sin(rad) * rIn}
                x2={100 + Math.cos(rad) * 92}
                y2={100 + Math.sin(rad) * 92}
                stroke={isRed ? palette.redline : palette.tickMinor}
                strokeOpacity={isHalf ? 0.75 : 0.45}
                strokeWidth={isHalf ? 1.2 : 0.8}
              />
            );
          })}
          {majorTicks.map((tick) => {
            const isRed = tick >= redline;
            const rad = ((rpmToAngle(tick) - 90) * Math.PI) / 180;
            return (
              <g key={`lfa-${tick}`}>
                <line
                  x1={100 + Math.cos(rad) * 80}
                  y1={100 + Math.sin(rad) * 80}
                  x2={100 + Math.cos(rad) * 92}
                  y2={100 + Math.sin(rad) * 92}
                  stroke={isRed ? palette.redline : palette.tickMajor}
                  strokeWidth={2}
                />
                <text
                  x={100 + Math.cos(rad) * 66}
                  y={100 + Math.sin(rad) * 66}
                  fill={isRed ? palette.redline : palette.tickText}
                  fontSize="10.5"
                  fontWeight="700"
                  fontFamily="var(--font-mono)"
                  textAnchor="middle"
                  dominantBaseline="middle"
                >
                  {tick / 1000}
                </text>
              </g>
            );
          })}
        </svg>

        <div
          ref={lfaNeedleRef}
          className="absolute w-1 rounded-t-sm cluster-needle"
          style={{
            backgroundColor: palette.needle,
            color: palette.needle,
            left: 'calc(50% - 2px)',
            transform: `rotate(${startAngle}deg)`,
            zIndex: 5,
          }}
        />
        <div
          className="absolute w-13 h-13 rounded-full border-2 z-10 flex items-center justify-center needle-cap"
          style={{
            borderColor: isRedAlert ? palette.redline : palette.needleCapBorder,
          }}
        >
          <span
            className="font-display text-2xl font-bold tabular-nums"
            style={{ color: gear === 'N' ? palette.shiftMid : palette.tickText }}
          >
            {gear}
          </span>
        </div>
        <div className="dial-glass" />
        <div
          className="absolute bottom-8 text-[9px] font-mono tracking-widest"
          style={{ color: palette.tickMinor }}
        >
          LFA · 1LR-GUE
        </div>
        </div>
      </div>

      <div
        className={`flex order-3 flex-col justify-between rounded-[var(--radius-panel)] border transition-all duration-300 ease-out overflow-hidden ${
          ringShifted
            ? 'w-32 sm:w-0 sm:p-0 sm:border-0 sm:opacity-0 h-36 sm:h-44 2xl:h-56 p-3'
            : 'w-32 sm:w-36 h-36 sm:h-44 2xl:w-44 2xl:h-56 p-3'
        }`}
        style={{ backgroundColor: 'var(--bg-well)', borderColor: 'var(--border-subtle)' }}
      >
        <div>
          <div className="text-[9px] uppercase tracking-widest text-[var(--text-muted)]">G-Force</div>
          <div className="font-display text-xl font-bold tabular-nums text-[var(--text-primary)] mt-0.5">
            {gForce >= 0 ? '+' : ''}
            {gForce.toFixed(2)}G
          </div>
        </div>
        <div className="pt-2 border-t border-[var(--border-subtle)]">
          <div className="text-[9px] uppercase tracking-widest text-[var(--text-muted)]">EGT</div>
          <div
            className="text-sm font-bold tabular-nums"
            style={{ color: exhaustTempC >= 550 ? palette.redline : 'var(--text-primary)' }}
          >
            {Math.round(exhaustTempC)}°C
          </div>
        </div>
      </div>
    </div>
  );
}

// Track TFT cluster
const F1_SHIFT_LEDS = Array.from({ length: 15 }, (_, idx) => ({
  idx,
  ratio: 0.68 + (idx / 14) * 0.32,
}));

const TRACK_BARS = Array.from({ length: 32 }, (_, idx) => ({
  idx,
  ratio: (idx + 1) / 32,
  heightPct: 32 + Math.pow(idx / 31, 0.72) * 68,
}));

export function TrackTftCluster({
  engineId,
  rpm,
  speed,
  redline,
  gear,
  isFuelCut,
  exhaustTempC,
  gForce,
  theme,
}: ClusterProps) {
  const palette = THEME_META[theme];
  const isC7 = engineId === 'V8-CrossPlane';
  const maxRpm = isC7 ? 8000 : redline + 1500;
  const rpmRatio = Math.min(1.15, Math.max(0, rpm / redline));
  const barMaxRatio = rpm / maxRpm;
  const redlineRatio = redline / maxRpm;

  const trackAccent = isC7 ? '#facc15' : '#ef4444';

  return (
    <div className="cluster-housing w-full max-w-[640px] 2xl:max-w-[740px] flex flex-col gap-2">
      <div
        className="flex items-center justify-between gap-1 px-3 py-1.5 rounded-[var(--radius-control)] border shadow-inner"
        style={{ backgroundColor: 'var(--bg-well)', borderColor: 'var(--border-subtle)' }}
      >
        {F1_SHIFT_LEDS.map((led) => {
          const active = rpmRatio >= led.ratio;
          const flash = isFuelCut && led.idx >= 10;
          const color =
            led.idx < 5
              ? palette.shiftLow
              : led.idx < 10
                ? palette.shiftMid
                : palette.shiftHigh;
          return (
            <div
              key={led.idx}
              className={`h-2 flex-1 rounded-[1px] ${flash ? 'animate-pulse' : ''}`}
              style={{
                backgroundColor: active ? color : palette.ledOff,
                boxShadow: active ? `0 0 6px ${color}` : 'none',
              }}
            />
          );
        })}
      </div>

      <div
        className="rounded-[var(--radius-panel)] border-2 p-3 flex flex-col gap-2.5"
        style={{ backgroundColor: palette.dialBg, borderColor: palette.dialRing }}
      >
        <div className="flex flex-col gap-1">
          <div className="flex items-end gap-[3px] h-22 xl:h-26 2xl:h-32">
            {TRACK_BARS.map((bar) => {
              const active = barMaxRatio >= bar.ratio;
              const isRedZone = bar.ratio >= redlineRatio;
              const fill = !active
                ? palette.ledOff
                : isRedZone
                  ? palette.redline
                  : bar.ratio >= redlineRatio * 0.85
                    ? trackAccent
                    : palette.tickText;
              return (
                <div
                  key={bar.idx}
                  className="flex-1 rounded-t-[1px]"
                  style={{ height: `${bar.heightPct}%`, backgroundColor: fill }}
                />
              );
            })}
          </div>
          <div
            className="relative h-3.5 text-[9px] font-mono tabular-nums pt-0.5 border-t"
            style={{ color: palette.tickMinor, borderColor: palette.dialRing }}
          >
            <span className="absolute left-0">0</span>
            <span
              className="absolute -translate-x-1/2"
              style={{ left: `${(0.25 * 100).toFixed(1)}%` }}
            >
              {(maxRpm * 0.25 / 1000).toFixed(1)}k
            </span>
            <span
              className="absolute -translate-x-1/2"
              style={{ left: `${(0.5 * 100).toFixed(1)}%` }}
            >
              {(maxRpm * 0.5 / 1000).toFixed(1)}k
            </span>
            {redlineRatio >= 0.86 && (
              <span
                className="absolute -translate-x-1/2 whitespace-nowrap"
                style={{ left: '75%' }}
              >
                {(maxRpm * 0.75 / 1000).toFixed(1)}k
              </span>
            )}
            <span
              className="absolute -translate-x-1/2 font-semibold whitespace-nowrap"
              style={{ left: `${(redlineRatio * 100).toFixed(1)}%`, color: palette.redline }}
            >
              {(redline / 1000).toFixed(1)}k
            </span>
            {redlineRatio < 0.86 && (
              <span className="absolute right-0 whitespace-nowrap">
                {(maxRpm / 1000).toFixed(1)}k
              </span>
            )}
          </div>
        </div>

        <div
          className="grid grid-cols-[1fr_96px_1fr] sm:grid-cols-[1fr_132px_1fr] gap-2.5 items-stretch pt-2 border-t"
          style={{ borderColor: palette.dialRing }}
        >
          <div
            className="rounded-[var(--radius-control)] border p-2 flex flex-col justify-between"
            style={{ borderColor: palette.dialRing, backgroundColor: 'var(--bg-panel)' }}
          >
            <div>
              <div className="text-[9px] uppercase tracking-widest text-[var(--text-muted)]">
                {isC7 ? 'C7 Track' : 'Panigale V4'}
              </div>
              <div className="flex items-baseline gap-1">
                <span className="font-display text-4xl 2xl:text-5xl font-bold tabular-nums text-[var(--text-primary)]">
                  {Math.round(speed)}
                </span>
                <span className="text-[10px] text-[var(--text-muted)]">KM/H</span>
              </div>
            </div>
            <div className="pt-1 border-t border-[var(--border-subtle)] flex justify-between text-xs font-bold tabular-nums">
              <span className="text-[var(--text-muted)] text-[9px]">RPM</span>
              <span style={{ color: isFuelCut ? palette.redline : 'var(--text-primary)' }}>
                {Math.floor(rpm).toString().padStart(4, '0')}
              </span>
            </div>
          </div>

          <div
            className="rounded-[var(--radius-control)] border-2 flex flex-col items-center justify-center py-1.5"
            style={{
              borderColor: gear === 'N' ? palette.shiftMid : trackAccent,
              backgroundColor: 'var(--bg-well)',
            }}
          >
            <span className="text-[8px] uppercase tracking-widest text-[var(--text-muted)]">
              Gear
            </span>
            <span
              className="font-display text-6xl 2xl:text-7xl font-bold leading-none tabular-nums"
              style={{ color: gear === 'N' ? palette.shiftMid : trackAccent }}
            >
              {gear}
            </span>
          </div>

          <div
            className="rounded-[var(--radius-control)] border p-2 flex flex-col justify-between"
            style={{ borderColor: palette.dialRing, backgroundColor: 'var(--bg-panel)' }}
          >
            <div className="flex justify-between items-baseline gap-2">
              <span className="text-[9px] uppercase tracking-widest text-[var(--text-muted)]">
                G-Load
              </span>
              <span className="text-xs font-bold tabular-nums text-[var(--text-primary)]">
                {gForce >= 0 ? '+' : ''}
                {gForce.toFixed(2)}G
              </span>
            </div>
            <div className="pt-1 border-t border-[var(--border-subtle)] flex justify-between items-baseline">
              <span className="text-[9px] text-[var(--text-muted)]">EGT</span>
              <span
                className="text-xs font-bold tabular-nums"
                style={{
                  color: (() => {
                    const st = getEgtStatus(exhaustTempC, ENGINES[engineId]);
                    return st === 'danger'
                      ? palette.redline
                      : st === 'warn'
                        ? 'var(--warn)'
                        : 'var(--text-primary)';
                  })(),
                }}
              >
                {Math.round(exhaustTempC)}°C
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

const GR_RPM_SEGMENTS = Array.from({ length: 28 }, (_, idx) => ({
  idx,
  ratio: (idx + 1) / 28,
}));

export function GrYarisTftCluster({
  rpm,
  speed,
  redline,
  gear,
  isFuelCut,
  boostBar,
  exhaustTempC,
  gForce,
  theme,
}: ClusterProps) {
  const palette = THEME_META[theme];
  const maxRpm = redline + 1000;
  const barRatio = Math.min(1, Math.max(0, rpm / maxRpm));
  const redlineRatio = redline / maxRpm;
  const shiftWarn = rpm >= redline * 0.9;
  const boostPct = Math.min(100, Math.max(0, (boostBar / 1.7) * 100));
  const grSplit =
    boostBar > 0.7 || gForce > 0.35 ? '30:70' : boostBar > 0.25 ? '50:50' : '60:40';

  return (
    <div className="cluster-housing w-full max-w-[620px] 2xl:max-w-[700px] flex flex-col gap-2">
      <div
        className="rounded-[var(--radius-panel)] border-2 p-3 flex flex-col gap-2.5"
        style={{ backgroundColor: palette.dialBg, borderColor: palette.dialRing }}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-[9px] font-bold tracking-widest text-[var(--text-muted)]">
            GR-FOUR · TRACK
          </span>
          <div
            className={`px-2 py-0.5 rounded-[2px] text-[8px] font-bold tracking-widest ${
              shiftWarn
                ? 'bg-[#ef4444] text-white'
                : 'bg-[var(--bg-well)] text-[var(--text-muted)]'
            } ${isFuelCut ? 'animate-pulse' : ''}`}
          >
            {shiftWarn ? 'SHIFT' : 'G16E-GTS'}
          </div>
        </div>

        <div className="flex flex-col gap-1">
          <div className="flex items-end gap-[2px] h-10 xl:h-12">
            {GR_RPM_SEGMENTS.map((seg) => {
              const active = barRatio >= seg.ratio;
              const isRed = seg.ratio >= redlineRatio;
              const fill = !active
                ? palette.ledOff
                : isRed
                  ? palette.redline
                  : seg.ratio >= redlineRatio * 0.85
                    ? '#f59e0b'
                    : '#e4e4e7';
              return (
                <div
                  key={seg.idx}
                  className="flex-1 rounded-t-[1px] h-full"
                  style={{ backgroundColor: fill }}
                />
              );
            })}
          </div>
          <div
            className="relative h-3.5 text-[9px] font-mono tabular-nums pt-0.5 border-t"
            style={{ color: palette.tickMinor, borderColor: palette.dialRing }}
          >
            <span className="absolute left-0">0</span>
            <span className="absolute left-[25%] -translate-x-1/2">2</span>
            <span className="absolute left-[50%] -translate-x-1/2">4</span>
            <span className="absolute left-[75%] -translate-x-1/2">6</span>
            <span
              className="absolute -translate-x-1/2 font-semibold"
              style={{ left: `${(redlineRatio * 100).toFixed(1)}%`, color: palette.redline }}
            >
              {(redline / 1000).toFixed(0)} RL
            </span>
            <span className="absolute right-0">{(maxRpm / 1000).toFixed(0)}</span>
          </div>
        </div>

        <div
          className="grid grid-cols-[1fr_110px_1fr] sm:grid-cols-[1fr_136px_1fr] gap-2.5 items-stretch pt-1.5 border-t"
          style={{ borderColor: palette.dialRing }}
        >
          <div
            className="rounded-[var(--radius-control)] border p-2 flex flex-col justify-between"
            style={{ borderColor: palette.dialRing, backgroundColor: 'var(--bg-panel)' }}
          >
            <div>
              <div className="text-[8px] uppercase tracking-widest text-[var(--text-muted)]">
                BOOST
              </div>
              <div className="font-display text-xl font-bold tabular-nums text-[var(--text-primary)]">
                {boostBar.toFixed(2)}
                <span className="text-[9px] text-[var(--text-muted)] ml-0.5">BAR</span>
              </div>
            </div>
            <div className="w-full h-1.5 bg-[var(--bg-well)] rounded-[2px] overflow-hidden border border-[var(--border-subtle)]">
              <div
                className="h-full transition-all duration-75"
                style={{ width: `${boostPct}%`, backgroundColor: '#ef4444' }}
              />
            </div>
          </div>

          <div
            className="rounded-[var(--radius-control)] border-2 flex flex-col items-center justify-center py-1"
            style={{
              borderColor: gear === 'N' ? palette.shiftMid : '#ef4444',
              backgroundColor: 'var(--bg-well)',
            }}
          >
            <span
              className="font-display text-4xl font-bold leading-none tabular-nums"
              style={{ color: gear === 'N' ? palette.shiftMid : 'var(--text-primary)' }}
            >
              {gear}
            </span>
            <span className="font-display text-xl font-bold tabular-nums text-[var(--text-primary)] mt-1">
              {Math.round(speed)}
              <span className="text-[9px] text-[var(--text-muted)] ml-0.5">KM/H</span>
            </span>
            <span
              className="text-[9px] font-mono tabular-nums"
              style={{ color: isFuelCut ? palette.redline : 'var(--text-muted)' }}
            >
              {Math.floor(rpm)} RPM
            </span>
          </div>

          <div
            className="rounded-[var(--radius-control)] border p-2 flex flex-col justify-between"
            style={{ borderColor: palette.dialRing, backgroundColor: 'var(--bg-panel)' }}
          >
            <div className="flex justify-between items-baseline gap-2">
              <span className="text-[8px] text-[var(--text-muted)]">SPLIT</span>
              <span className="text-[10px] font-bold text-[#ef4444]">{grSplit}</span>
            </div>
            <div className="flex justify-between items-baseline gap-2">
              <span className="text-[8px] text-[var(--text-muted)]">G-LOAD</span>
              <span className="text-[11px] font-bold tabular-nums text-[var(--text-primary)]">
                {gForce >= 0 ? '+' : ''}
                {gForce.toFixed(2)}G
              </span>
            </div>
            <div className="pt-1 border-t border-[var(--border-subtle)] flex justify-between items-baseline">
              <span className="text-[8px] text-[var(--text-muted)]">EGT</span>
              <span
                className="text-[11px] font-bold tabular-nums"
                style={{
                color: (() => {
                  const st = getEgtStatus(exhaustTempC, ENGINES['Inline-3']);
                  return st === 'danger'
                    ? palette.redline
                    : st === 'warn'
                      ? 'var(--warn)'
                      : 'var(--text-primary)';
                })(),
              }}
              >
                {Math.round(exhaustTempC)}°C
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
