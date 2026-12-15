import React, { memo } from 'react';
import { ENGINES } from '../data/engines';
import { getEgtStatus } from '../utils/engineUtils';

interface TelemetryBarProps {
  engineId?: string;
  time0to100: number | null;
  time0to200: number | null;
  best0to100?: number | null;
  best0to200?: number | null;
  gForce: number;
  exhaustTempC: number;
  isLaunchControl: boolean;
  isWheelspin: boolean;
  isTcsActive?: boolean;
  canLaunchHint?: boolean;
}

export const TelemetryBar = memo(
  ({
    engineId,
    time0to100,
    time0to200,
    best0to100 = null,
    best0to200 = null,
    gForce,
    exhaustTempC,
    isLaunchControl,
    isWheelspin,
    isTcsActive = false,
    canLaunchHint = false,
  }: TelemetryBarProps) => {
    const egtStatus = getEgtStatus(exhaustTempC, engineId ? ENGINES[engineId] : undefined);
    const tempClass =
      egtStatus === 'danger'
        ? 'text-[var(--danger)]'
        : egtStatus === 'warn'
          ? 'text-[var(--warn)]'
          : 'text-[var(--text-primary)]';

    return (
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 bg-[var(--bg-well)] rounded-[var(--radius-control)] border border-[var(--border-subtle)] px-3 py-1.5 font-mono text-[11px]">
        <div className="flex items-center gap-1.5">
          <span className="text-[var(--text-muted)]">0–100</span>
          <span
            title={best0to100 !== null ? `PB: ${best0to100.toFixed(2)}s` : undefined}
            className={`font-bold tabular-nums w-12 ${
              time0to100 !== null
                ? 'text-[var(--text-primary)]'
                : 'text-[var(--text-muted)]'
            }`}
          >
            {time0to100 !== null
              ? `${time0to100.toFixed(1)}s`
              : best0to100 !== null
                ? `${best0to100.toFixed(1)}s`
                : '--.-s'}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <span className="text-[var(--text-muted)]">0–200</span>
          <span
            title={best0to200 !== null ? `PB: ${best0to200.toFixed(2)}s` : undefined}
            className={`font-bold tabular-nums w-12 ${
              time0to200 !== null
                ? 'text-[var(--text-primary)]'
                : 'text-[var(--text-muted)]'
            }`}
          >
            {time0to200 !== null
              ? `${time0to200.toFixed(1)}s`
              : best0to200 !== null
                ? `${best0to200.toFixed(1)}s`
                : '--.-s'}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <span className="text-[var(--text-muted)]">ACCEL</span>
          <span
            className={`font-bold tabular-nums w-14 ${
              gForce >= 0 ? 'text-[var(--ok)]' : 'text-[var(--danger)]'
            }`}
          >
            {gForce >= 0 ? '+' : ''}
            {gForce.toFixed(2)}G
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <span className="text-[var(--text-muted)]">EGT</span>
          <span className={`font-bold tabular-nums w-12 ${tempClass}`}>
            {Math.round(exhaustTempC)}°C
          </span>
        </div>

        <div className="w-[120px] h-4 shrink-0 flex items-center justify-center pl-2 border-l border-[var(--border-subtle)]">
          {isLaunchControl ? (
            <span className="px-2 py-[2px] leading-none rounded-[var(--radius-control)] bg-[var(--warn)]/15 text-[var(--warn)] border border-[var(--warn)]/50 text-[10px] font-bold tracking-wider animate-pulse whitespace-nowrap">
              LAUNCH CTRL
            </span>
          ) : isTcsActive ? (
            <span className="px-2 py-[2px] leading-none rounded-[var(--radius-control)] bg-[var(--warn)]/20 text-[var(--warn)] border border-[var(--warn)]/60 text-[10px] font-bold tracking-wider animate-pulse whitespace-nowrap">
              TCS ACTIVE
            </span>
          ) : isWheelspin ? (
            <span className="px-2 py-[2px] leading-none rounded-[var(--radius-control)] bg-[var(--danger)]/15 text-[var(--danger)] border border-[var(--danger)]/50 text-[10px] font-bold tracking-wider whitespace-nowrap">
              WHEELSPIN
            </span>
          ) : canLaunchHint ? (
            <span className="px-2 py-[2px] leading-none rounded-[var(--radius-control)] bg-[var(--warn)]/10 text-[var(--warn)] border border-[var(--warn)]/35 text-[10px] font-bold tracking-wider whitespace-nowrap">
              LC READY (S+W)
            </span>
          ) : (
            <span className="text-[10px] leading-none text-[var(--text-muted)] font-semibold tracking-wider whitespace-nowrap">
              STANDBY
            </span>
          )}
        </div>
      </div>
    );
  }
);
