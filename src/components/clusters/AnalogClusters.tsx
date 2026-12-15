import React from 'react';
import { ENGINES } from '../../data/engines';
import { THEME_META } from '../../theme';
import { getEgtStatus } from '../../utils/engineUtils';
import { buildMinorTicks, useSpringNeedle, type ClusterProps } from './shared';

// Dual-dial cluster
export function DualDialCluster(props: ClusterProps) {
  const {
    engineId,
    rpm,
    speed,
    redline,
    balanceFactor,
    gear,
    isFuelCut,
    isTurbo,
    boostBar,
    exhaustTempC,
    engineTempC = 28,
    autoTransmission = true,
    theme,
  } = props;

  const palette = THEME_META[theme];
  const isDyno = theme === 'dyno';
  const isE46 = engineId === 'Inline-6';
  const isSti = engineId === 'Boxer-4';
  const isHellcat = engineId === 'V8-Supercharged';
  const maxRpm = isE46 ? 9000 : isSti ? 8000 : isHellcat ? 7000 : redline + 1500;
  const startAngle = 225;
  const angleRange = 270;

  const dialBg = isDyno
    ? palette.dialBg
    : isE46
      ? '#141312'
      : isSti
        ? '#120c0e'
        : isHellcat
          ? '#100c0d'
          : '#0a0b0e';

  const tickMajor = isDyno
    ? palette.tickMajor
    : isE46
      ? '#ff841f'
      : isSti
        ? '#f4f4f5'
        : isHellcat
          ? '#f8fafc'
          : '#f4f4f5';

  const needleColor = isE46
    ? '#ff6a00'
    : isSti
      ? '#e11d48'
      : isHellcat
        ? '#ef4444'
        : '#ef4444';

  const ringColor = isE46
    ? '#3a2b1d'
    : isSti
      ? '#4a1d28'
      : isHellcat
        ? '#521a20'
        : palette.dialRing;

  const rpmNeedleRef = useSpringNeedle(
    rpm,
    maxRpm,
    redline,
    balanceFactor,
    startAngle,
    angleRange,
    true
  );

  const speedMax = isHellcat ? 320 : isE46 ? 300 : 280;
  const speedNeedleRef = useSpringNeedle(
    speed,
    speedMax,
    speedMax,
    1,
    startAngle,
    angleRange,
    false
  );

  const majorTicks: number[] = [];
  const tickStep = 1000;
  for (let i = 0; i <= Math.floor(maxRpm / tickStep) * tickStep; i += tickStep) {
    majorTicks.push(i);
  }
  const speedTicks = isHellcat
    ? [0, 40, 80, 120, 160, 200, 240, 280, 320]
    : isE46
      ? [0, 50, 100, 150, 200, 250, 300]
      : [0, 40, 80, 120, 160, 200, 240, 280];
  const speedMinorTicks = buildMinorTicks(0, speedMax, isE46 ? 50 : 40, isE46 ? 5 : 4);
  const rpmMinorTicks = buildMinorTicks(0, Math.floor(maxRpm / tickStep) * tickStep, tickStep, 4);

  const rpmToAngle = (r: number) =>
    startAngle + (Math.min(Math.max(r, 0), maxRpm) / maxRpm) * angleRange;

  const warmupSegments = [0, 1, 2, 3, 4, 5, 6];
  const warmRatio = Math.min(1, Math.max(0, (engineTempC - 28) / 50));
  const stiShiftLit = isSti && rpm >= redline * 0.9;
  const tachFirst = isSti || isHellcat;

  return (
    <div className="cluster-housing flex flex-wrap items-center justify-center gap-3">
      {/* Speedometer dial */}
      <div
        className={`relative ${tachFirst ? 'order-2 sm:order-3' : 'order-1'} w-48 h-48 sm:w-52 sm:h-52 xl:w-56 xl:h-56 2xl:w-72 2xl:h-72 rounded-full border-4 flex items-center justify-center dial-bezel`}
        style={{ backgroundColor: dialBg, borderColor: ringColor }}
      >
        <svg className="absolute inset-0 w-full h-full" viewBox="0 0 200 200">
          <circle cx="100" cy="100" r="95" fill="none" stroke={tickMajor} strokeOpacity="0.18" strokeWidth="0.8" />
          {speedMinorTicks.map(({ value, isHalf }) => {
            const rad = (((startAngle + (value / speedMax) * angleRange) - 90) * Math.PI) / 180;
            const rIn = isHalf ? 85 : 88;
            return (
              <line
                key={`sp-m-${value}`}
                x1={100 + Math.cos(rad) * rIn}
                y1={100 + Math.sin(rad) * rIn}
                x2={100 + Math.cos(rad) * 93}
                y2={100 + Math.sin(rad) * 93}
                stroke={tickMajor}
                strokeOpacity={isHalf ? 0.65 : 0.35}
                strokeWidth={isHalf ? 1.2 : 0.8}
              />
            );
          })}
          {speedTicks.map((s) => {
            const angle = startAngle + (s / speedMax) * angleRange;
            const rad = ((angle - 90) * Math.PI) / 180;
            return (
              <g key={`sp-${s}`}>
                <line
                  x1={100 + Math.cos(rad) * 82}
                  y1={100 + Math.sin(rad) * 82}
                  x2={100 + Math.cos(rad) * 93}
                  y2={100 + Math.sin(rad) * 93}
                  stroke={tickMajor}
                  strokeWidth={2}
                />
                <text
                  x={100 + Math.cos(rad) * 65}
                  y={100 + Math.sin(rad) * 65}
                  fill={tickMajor}
                  fontSize="9.5"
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
            backgroundColor: needleColor,
            color: needleColor,
            left: 'calc(50% - 2px)',
            transform: `rotate(${startAngle}deg)`,
            zIndex: 5,
          }}
        />
        <div
          className="absolute w-7 h-7 rounded-full border-2 z-10 needle-cap"
          style={{ borderColor: ringColor }}
        />
        <div className="dial-glass" />
        <div className="absolute bottom-7 flex flex-col items-center">
          <span
            className="font-mono text-xs font-bold tabular-nums"
            style={{ color: tickMajor }}
          >
            {Math.round(speed)} KM/H
          </span>
          <span className="text-[8px] font-mono text-[var(--text-muted)]">
            {isE46
              ? autoTransmission
                ? 'M3 SMG'
                : 'M3 6MT'
              : isHellcat
                ? 'SRT 200+'
                : 'SYMMETRICAL'}
          </span>
        </div>
      </div>

      {/* Center info display */}
      <div
        className="order-3 sm:order-2 w-full sm:w-32 sm:h-48 xl:w-36 xl:h-52 2xl:w-40 2xl:h-56 rounded-[var(--radius-panel)] border p-2.5 flex flex-row sm:flex-col justify-between items-center text-center gap-3 sm:gap-0"
        style={{
          backgroundColor: 'var(--bg-well)',
          borderColor: ringColor,
        }}
      >
        <div
          className="text-[9px] font-bold tracking-widest uppercase sm:w-full sm:pb-1 sm:border-b border-[var(--border-subtle)]"
          style={{ color: isE46 ? '#ff841f' : needleColor }}
        >
          {isE46 ? 'M3 · S54' : isSti ? 'STI · DCCD' : 'SRT · HEMI'}
        </div>

        <div className="flex flex-col items-center">
          <span className="text-[8px] text-[var(--text-muted)] uppercase">Gear</span>
          <span
            className="font-display text-4xl font-bold leading-none tabular-nums"
            style={{ color: gear === 'N' ? palette.shiftMid : 'var(--text-primary)' }}
          >
            {gear}
          </span>
        </div>

        {isTurbo ? (
          <div className="sm:w-full sm:pt-1 sm:border-t border-[var(--border-subtle)]">
            <div className="text-[8px] text-[var(--text-muted)]">BOOST</div>
            <div className="text-xs font-bold tabular-nums text-[var(--text-primary)]">
              {boostBar.toFixed(2)} BAR
            </div>
          </div>
        ) : (
          <div className="sm:w-full sm:pt-1 sm:border-t border-[var(--border-subtle)]">
            <div className="text-[8px] text-[var(--text-muted)]">EGT</div>
            <div className="text-xs font-bold tabular-nums text-[var(--text-primary)]">
              {Math.round(exhaustTempC)}°C
            </div>
          </div>
        )}
      </div>

      {/* Tachometer dial */}
      <div
        className={`relative ${tachFirst ? 'order-1' : 'order-2 sm:order-3'} w-48 h-48 sm:w-52 sm:h-52 xl:w-56 xl:h-56 2xl:w-72 2xl:h-72 rounded-full border-4 flex items-center justify-center dial-bezel`}
        style={{ backgroundColor: dialBg, borderColor: ringColor }}
      >
        {isSti && (
          <div
            className={`absolute top-3 px-1.5 py-0.5 rounded-[2px] text-[8px] font-bold tracking-widest z-20 ${
              stiShiftLit
                ? 'bg-[#e11d48] text-white'
                : isDyno
                  ? 'bg-[#e5e7eb] text-[#9ca3af]'
                  : 'bg-[#2a151a] text-[#6e3a46]'
            }`}
          >
            REV
          </div>
        )}

        <svg className="absolute inset-0 w-full h-full" viewBox="0 0 200 200">
          <circle cx="100" cy="100" r="95" fill="none" stroke={tickMajor} strokeOpacity="0.18" strokeWidth="0.8" />
          {rpmMinorTicks.map(({ value, isHalf }) => {
            const isRed = value >= redline;
            const rad = ((rpmToAngle(value) - 90) * Math.PI) / 180;
            const rIn = isHalf ? 85 : 88;
            return (
              <line
                key={`rpm-m-${value}`}
                x1={100 + Math.cos(rad) * rIn}
                y1={100 + Math.sin(rad) * rIn}
                x2={100 + Math.cos(rad) * 93}
                y2={100 + Math.sin(rad) * 93}
                stroke={isRed ? palette.redline : tickMajor}
                strokeOpacity={isHalf ? 0.65 : 0.35}
                strokeWidth={isHalf ? 1.2 : 0.8}
              />
            );
          })}
          {majorTicks.map((tick) => {
            const angle = rpmToAngle(tick);
            const isRed = tick >= redline;
            const rad = ((angle - 90) * Math.PI) / 180;
            return (
              <g key={`rpm-${tick}`}>
                <line
                  x1={100 + Math.cos(rad) * 82}
                  y1={100 + Math.sin(rad) * 82}
                  x2={100 + Math.cos(rad) * 93}
                  y2={100 + Math.sin(rad) * 93}
                  stroke={isRed ? palette.redline : tickMajor}
                  strokeWidth={2}
                />
                <text
                  x={100 + Math.cos(rad) * 66}
                  y={100 + Math.sin(rad) * 66}
                  fill={isRed ? palette.redline : tickMajor}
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
          <path
            d={`M ${100 + Math.cos(((rpmToAngle(redline) - 90) * Math.PI) / 180) * 88} ${100 + Math.sin(((rpmToAngle(redline) - 90) * Math.PI) / 180) * 88} A 88 88 0 0 1 ${100 + Math.cos(((rpmToAngle(maxRpm) - 90) * Math.PI) / 180) * 88} ${100 + Math.sin(((rpmToAngle(maxRpm) - 90) * Math.PI) / 180) * 88}`}
            fill="none"
            stroke={palette.redline}
            strokeWidth="4.5"
            opacity="0.85"
          />
          {isE46 &&
            warmupSegments.map((seg) => {
              const segStart = 392 + seg * 7.8;
              const segEnd = segStart + 5.6;
              const r1 = ((segStart - 90) * Math.PI) / 180;
              const r2 = ((segEnd - 90) * Math.PI) / 180;
              const radius = 76;
              const lit = seg >= 5 ? true : warmRatio < (seg + 1) / 5;
              const ledColor = seg >= 5 ? '#ef4444' : '#f59e0b';
              return (
                <path
                  key={`wu-${seg}`}
                  d={`M ${100 + Math.cos(r1) * radius} ${100 + Math.sin(r1) * radius} A ${radius} ${radius} 0 0 1 ${100 + Math.cos(r2) * radius} ${100 + Math.sin(r2) * radius}`}
                  fill="none"
                  stroke={lit ? ledColor : '#29221b'}
                  strokeWidth="4.2"
                  strokeLinecap="butt"
                  style={lit ? { filter: `drop-shadow(0 0 3px ${ledColor})` } : undefined}
                />
              );
            })}
        </svg>

        <div
          ref={rpmNeedleRef}
          className="absolute w-1 rounded-t-sm cluster-needle"
          style={{
            backgroundColor: needleColor,
            color: needleColor,
            left: 'calc(50% - 2px)',
            transform: `rotate(${startAngle}deg)`,
            zIndex: 5,
          }}
        />
        <div
          className="absolute w-7 h-7 rounded-full border-2 z-10 needle-cap"
          style={{ borderColor: ringColor }}
        />
        <div className="dial-glass" />
        <div className="absolute bottom-7 flex flex-col items-center">
          <span
            className="font-mono text-xs font-bold tabular-nums"
            style={{ color: isFuelCut ? palette.redline : tickMajor }}
          >
            {Math.floor(rpm).toString().padStart(4, '0')}
          </span>
          <span className="text-[8px] font-mono text-[var(--text-muted)]">RPM x1000</span>
        </div>
      </div>
    </div>
  );
}

// Three-pod cluster
export function ThreePodZCluster({
  rpm,
  speed,
  redline,
  balanceFactor,
  gear,
  isFuelCut,
  exhaustTempC,
  theme,
}: ClusterProps) {
  const palette = THEME_META[theme];
  const isDyno = theme === 'dyno';
  const maxRpm = redline + 1500;
  const startAngle = 225;
  const angleRange = 270;

  const dialBg = isDyno ? palette.dialBg : '#12100e';
  const zOrange = '#ff7b1c';
  const tickColor = isDyno ? palette.tickMajor : '#f5ede0';

  const rpmNeedleRef = useSpringNeedle(
    rpm,
    maxRpm,
    redline,
    balanceFactor,
    startAngle,
    angleRange,
    true
  );
  const speedNeedleRef = useSpringNeedle(speed, 280, 280, 1, startAngle, angleRange, false);

  const rpmTicks = [0, 1000, 2000, 3000, 4000, 5000, 6000, 7000, 8000, 9000];
  const rpmMinorTicks = buildMinorTicks(0, 9000, 1000, 4);
  const speedTicks = [0, 40, 80, 120, 160, 200, 240, 280];
  const speedMinorTicks = buildMinorTicks(0, 280, 40, 4);
  const rpmToAngle = (r: number) =>
    startAngle + (Math.min(Math.max(r, 0), maxRpm) / maxRpm) * angleRange;

  const shiftAlert = rpm >= redline * 0.92;

  return (
    <div className="cluster-housing flex flex-wrap sm:flex-nowrap items-center justify-center gap-3">
      {/* Left pod: info display */}
      <div
        className="flex order-2 sm:order-1 relative w-36 h-36 sm:w-40 sm:h-40 xl:w-44 xl:h-44 2xl:w-52 2xl:h-52 rounded-full border-4 flex-col items-center justify-center gap-1.5 text-center"
        style={{ backgroundColor: dialBg, borderColor: isDyno ? '#c5c9d1' : '#3a3026' }}
      >
        <span className="text-[8px] font-mono uppercase tracking-widest text-[var(--text-muted)]">
          Z-INFO
        </span>
        <div
          className={`px-3 py-1 rounded-[3px] border ${
            isDyno ? 'border-[#c5c9d1] bg-[#e8eaee]' : 'border-[#3a3026] bg-[#1a140e]'
          }`}
        >
          <div className={`text-[8px] ${isDyno ? 'text-[#646b7a]' : 'text-[#a37d5c]'}`}>GEAR</div>
          <div className="font-display text-2xl font-bold leading-none" style={{ color: zOrange }}>
            {gear}
          </div>
        </div>
        <div className="text-[10px] font-mono font-bold tabular-nums" style={{ color: zOrange }}>
          EGT {Math.round(exhaustTempC)}°C
        </div>
      </div>

      {/* Center pod: tachometer */}
      <div className="basis-full sm:basis-auto flex justify-center order-1 sm:order-2">
        <div
          className="relative w-52 h-52 sm:w-56 sm:h-56 xl:w-64 xl:h-64 2xl:w-80 2xl:h-80 rounded-full border-4 flex items-center justify-center dial-bezel"
          style={{ backgroundColor: dialBg, borderColor: '#4d3d2e' }}
        >
        <div
          className={`absolute top-3.5 w-3 h-3 rounded-full z-20 ${
            shiftAlert ? 'bg-[#ef4444]' : 'bg-[#2a1d19]'
          }`}
          style={shiftAlert ? { boxShadow: '0 0 8px #ef4444' } : undefined}
        />
        <svg className="absolute inset-0 w-full h-full" viewBox="0 0 200 200">
          <circle cx="100" cy="100" r="95" fill="none" stroke={tickColor} strokeOpacity="0.18" strokeWidth="0.8" />
          {rpmMinorTicks.map(({ value, isHalf }) => {
            const isRed = value >= redline;
            const rad = ((rpmToAngle(value) - 90) * Math.PI) / 180;
            const rIn = isHalf ? 85 : 88;
            return (
              <line
                key={`zt-m-${value}`}
                x1={100 + Math.cos(rad) * rIn}
                y1={100 + Math.sin(rad) * rIn}
                x2={100 + Math.cos(rad) * 93}
                y2={100 + Math.sin(rad) * 93}
                stroke={isRed ? palette.redline : tickColor}
                strokeOpacity={isHalf ? 0.65 : 0.35}
                strokeWidth={isHalf ? 1.2 : 0.8}
              />
            );
          })}
          {rpmTicks.map((tick) => {
            const isRed = tick >= redline;
            const rad = ((rpmToAngle(tick) - 90) * Math.PI) / 180;
            return (
              <g key={`zt-${tick}`}>
                <line
                  x1={100 + Math.cos(rad) * 81}
                  y1={100 + Math.sin(rad) * 81}
                  x2={100 + Math.cos(rad) * 93}
                  y2={100 + Math.sin(rad) * 93}
                  stroke={isRed ? palette.redline : tickColor}
                  strokeWidth={2.2}
                />
                <text
                  x={100 + Math.cos(rad) * 65}
                  y={100 + Math.sin(rad) * 65}
                  fill={isRed ? palette.redline : zOrange}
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
            stroke={palette.redline}
            strokeWidth="5"
            opacity="0.85"
          />
        </svg>
        <div
          ref={rpmNeedleRef}
          className="absolute w-1 rounded-t-sm cluster-needle"
          style={{
            backgroundColor: zOrange,
            color: zOrange,
            left: 'calc(50% - 2px)',
            transform: `rotate(${startAngle}deg)`,
            zIndex: 5,
          }}
        />
        <div
          className="absolute w-9 h-9 rounded-full border-2 z-10 flex items-center justify-center needle-cap"
          style={{ borderColor: '#4d3d2e' }}
        >
          <span className="font-display text-base font-bold" style={{ color: zOrange }}>
            {gear}
          </span>
        </div>
        <div className="dial-glass" />
        <div className="absolute bottom-8 flex flex-col items-center">
          <span
            className="font-mono text-xs font-bold tabular-nums"
            style={{ color: isFuelCut ? palette.redline : zOrange }}
          >
            {Math.floor(rpm).toString().padStart(4, '0')}
          </span>
          <span className="text-[8px] font-mono text-[var(--text-muted)]">350Z · VQ35</span>
        </div>
        </div>
      </div>

      {/* Right pod: speedometer */}
      <div
        className="relative order-3 w-36 h-36 sm:w-40 sm:h-40 xl:w-44 xl:h-44 2xl:w-56 2xl:h-56 rounded-full border-4 flex items-center justify-center dial-bezel"
        style={{ backgroundColor: dialBg, borderColor: '#3a3026' }}
      >
        <svg className="absolute inset-0 w-full h-full" viewBox="0 0 200 200">
          <circle cx="100" cy="100" r="95" fill="none" stroke={tickColor} strokeOpacity="0.18" strokeWidth="0.8" />
          {speedMinorTicks.map(({ value, isHalf }) => {
            const rad = (((startAngle + (value / 280) * angleRange) - 90) * Math.PI) / 180;
            const rIn = isHalf ? 85 : 88;
            return (
              <line
                key={`zs-m-${value}`}
                x1={100 + Math.cos(rad) * rIn}
                y1={100 + Math.sin(rad) * rIn}
                x2={100 + Math.cos(rad) * 93}
                y2={100 + Math.sin(rad) * 93}
                stroke={tickColor}
                strokeOpacity={isHalf ? 0.65 : 0.35}
                strokeWidth={isHalf ? 1.2 : 0.8}
              />
            );
          })}
          {speedTicks.map((s) => {
            const rad = (((startAngle + (s / 280) * angleRange) - 90) * Math.PI) / 180;
            return (
              <g key={`zs-${s}`}>
                <line
                  x1={100 + Math.cos(rad) * 82}
                  y1={100 + Math.sin(rad) * 82}
                  x2={100 + Math.cos(rad) * 93}
                  y2={100 + Math.sin(rad) * 93}
                  stroke={tickColor}
                  strokeWidth={2}
                />
                <text
                  x={100 + Math.cos(rad) * 64}
                  y={100 + Math.sin(rad) * 64}
                  fill={tickColor}
                  fontSize="10"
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
            backgroundColor: zOrange,
            color: zOrange,
            left: 'calc(50% - 2px)',
            transform: `rotate(${startAngle}deg)`,
            zIndex: 5,
          }}
        />
        <div
          className="absolute w-6 h-6 rounded-full border-2 z-10 needle-cap"
          style={{ borderColor: '#3a3026' }}
        />
        <div className="dial-glass" />
        <span className="absolute bottom-6 text-[10px] font-mono font-bold tabular-nums" style={{ color: zOrange }}>
          {Math.round(speed)} KM/H
        </span>
      </div>
    </div>
  );
}

// Stack tachometer and auxiliary gauges
export function Stack787BCluster({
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
  const isDyno = theme === 'dyno';
  const maxRpm = 10000;
  const startAngle = 225;
  const angleRange = 270;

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

  return (
    <div
      className="cluster-carbon rounded-[var(--radius-panel)] border-2 p-3 flex flex-wrap sm:flex-nowrap items-center justify-center gap-3.5"
      style={{
        borderColor: isDyno ? '#b0b6c2' : '#2c2e33',
      }}
    >
      {/* Left auxiliary gauges */}
      <div className="flex order-2 sm:order-1 flex-row sm:flex-col gap-2">
        <div
          className="w-20 h-20 sm:w-28 sm:h-28 xl:w-30 xl:h-30 2xl:w-32 2xl:h-32 rounded-full border-2 flex flex-col items-center justify-center text-center"
          style={{
            backgroundColor: isDyno ? '#f8f9fa' : '#09090b',
            borderColor: palette.dialRing,
          }}
        >
          <span className="text-[8px] font-mono text-[var(--text-muted)]">SPEED</span>
          <span className="font-display text-2xl font-bold tabular-nums text-[var(--text-primary)]">
            {Math.round(speed)}
          </span>
          <span className="text-[8px] font-mono text-[var(--text-muted)]">KM/H</span>
        </div>
        <div
          className="w-20 h-20 sm:w-28 sm:h-28 xl:w-30 xl:h-30 2xl:w-32 2xl:h-32 rounded-full border-2 flex flex-col items-center justify-center text-center"
          style={{
            backgroundColor: isDyno ? '#f8f9fa' : '#09090b',
            borderColor: palette.dialRing,
          }}
        >
          <span className="text-[8px] font-mono text-[var(--text-muted)]">EXHAUST</span>
          <span
            className="font-mono text-sm font-bold tabular-nums"
            style={{
              color: (() => {
                const st = getEgtStatus(exhaustTempC, ENGINES['Rotary-4']);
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
          <span className="text-[8px] font-mono text-[var(--text-muted)]">R26B EGT</span>
        </div>
      </div>

      {/* Center tachometer */}
      <div className="basis-full sm:basis-auto flex justify-center order-1 sm:order-2">
        <div
          className="relative w-56 h-56 sm:w-60 sm:h-60 xl:w-68 xl:h-68 2xl:w-80 2xl:h-80 rounded-full border-4 flex items-center justify-center dial-bezel"
          style={{
            backgroundColor: isDyno ? '#ffffff' : '#070709',
            borderColor: isDyno ? '#9ca3af' : '#3a3d45',
          }}
        >
        <div
          className={`absolute top-3 px-2 py-0.5 rounded-[2px] text-[8px] font-bold tracking-widest z-20 ${
            rpm >= redline * 0.9 ? 'bg-[#ef4444] text-white' : 'bg-[#1f2024] text-[#52525b]'
          }`}
        >
          SHIFT
        </div>
        <svg className="absolute inset-0 w-full h-full" viewBox="0 0 200 200">
          <circle cx="100" cy="100" r="95" fill="none" stroke={palette.tickMinor} strokeOpacity="0.2" strokeWidth="0.8" />
          {minorTicks.map(({ value, isHalf }) => {
            const isRed = value >= redline;
            const rad = ((rpmToAngle(value) - 90) * Math.PI) / 180;
            const rIn = isHalf ? 85 : 88;
            return (
              <line
                key={`st-m-${value}`}
                x1={100 + Math.cos(rad) * rIn}
                y1={100 + Math.sin(rad) * rIn}
                x2={100 + Math.cos(rad) * 93}
                y2={100 + Math.sin(rad) * 93}
                stroke={isRed ? palette.redline : palette.tickMinor}
                strokeOpacity={isHalf ? 0.65 : 0.35}
                strokeWidth={isHalf ? 1.2 : 0.8}
              />
            );
          })}
          {ticks.map((tick) => {
            const isRed = tick >= redline;
            const rad = ((rpmToAngle(tick) - 90) * Math.PI) / 180;
            return (
              <g key={`st-${tick}`}>
                <line
                  x1={100 + Math.cos(rad) * 82}
                  y1={100 + Math.sin(rad) * 82}
                  x2={100 + Math.cos(rad) * 93}
                  y2={100 + Math.sin(rad) * 93}
                  stroke={isRed ? palette.redline : palette.tickMajor}
                  strokeWidth={2}
                />
                <text
                  x={100 + Math.cos(rad) * 66}
                  y={100 + Math.sin(rad) * 66}
                  fill={isRed ? palette.redline : palette.tickText}
                  fontSize="9.5"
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
            stroke={palette.redline}
            strokeWidth="5"
            opacity="0.9"
          />
        </svg>
        <div
          ref={rpmNeedleRef}
          className="absolute w-1 rounded-t-sm cluster-needle"
          style={{
            backgroundColor: '#ff4d00',
            color: '#ff4d00',
            left: 'calc(50% - 2px)',
            transform: `rotate(${startAngle}deg)`,
            zIndex: 5,
          }}
        />
        <div
          className="absolute w-9 h-9 rounded-full border-2 z-10 flex items-center justify-center needle-cap"
          style={{ borderColor: palette.needleCapBorder }}
        >
          <span className="text-[8px] font-bold tracking-wider text-[var(--text-muted)]">
            STACK
          </span>
        </div>
        <div className="dial-glass" />
        <div
          className="absolute bottom-7 px-2 py-0.5 rounded-[2px] border font-mono text-[10px] font-bold tabular-nums"
          style={{
            backgroundColor: isDyno ? '#e5e7eb' : '#181a18',
            borderColor: palette.dialRing,
            color: isFuelCut ? palette.redline : '#84cc16',
          }}
        >
          {Math.floor(rpm).toString().padStart(4, '0')} RPM
        </div>
        </div>
      </div>

      {/* Right auxiliary gauges */}
      <div className="flex order-3 flex-row sm:flex-col gap-2">
        <div
          className="w-20 h-20 sm:w-28 sm:h-28 xl:w-30 xl:h-30 2xl:w-32 2xl:h-32 rounded-full border-2 flex flex-col items-center justify-center text-center"
          style={{
            backgroundColor: isDyno ? '#f8f9fa' : '#09090b',
            borderColor: palette.dialRing,
          }}
        >
          <span className="text-[8px] font-mono text-[var(--text-muted)]">GEAR</span>
          <span
            className="font-display text-3xl font-bold leading-none tabular-nums"
            style={{ color: gear === 'N' ? palette.shiftMid : '#ff4d00' }}
          >
            {gear}
          </span>
          <span className="text-[8px] font-mono text-[var(--text-muted)]">LE MANS</span>
        </div>
        <div
          className="w-20 h-20 sm:w-28 sm:h-28 xl:w-30 xl:h-30 2xl:w-32 2xl:h-32 rounded-full border-2 flex flex-col items-center justify-center text-center"
          style={{
            backgroundColor: isDyno ? '#f8f9fa' : '#09090b',
            borderColor: palette.dialRing,
          }}
        >
          <span className="text-[8px] font-mono text-[var(--text-muted)]">G-LOAD</span>
          <span className="font-mono text-sm font-bold tabular-nums text-[var(--text-primary)]">
            {gForce >= 0 ? '+' : ''}
            {gForce.toFixed(2)}G
          </span>
          <span className="text-[8px] font-mono text-[var(--text-muted)]">4-ROTOR</span>
        </div>
      </div>
    </div>
  );
}
