import React, { useEffect, useRef, memo } from 'react';
import type { AcousticSpace, EngineAudio } from '../lib/AudioEngine';
import { THEME_META, type ClusterTheme } from '../theme';

interface AudioScopeProps {
  audioRef: React.RefObject<EngineAudio | null>;
  isStarted: boolean;
  isTurbo: boolean;
  isSupercharged?: boolean;
  space: AcousticSpace;
  exhaustOpen: number;
  reverbMix: number;
  turboGain: number;
  masterVolume: number;
  theme?: ClusterTheme;
  onSpaceChange: (space: AcousticSpace) => void;
  onExhaustChange: (val: number) => void;
  onReverbChange: (val: number) => void;
  onTurboGainChange: (val: number) => void;
  onMasterVolumeChange: (val: number) => void;
}

export const AudioScope = memo(
  ({
    audioRef,
    isStarted,
    isTurbo,
    isSupercharged = false,
    space,
    exhaustOpen,
    reverbMix,
    turboGain,
    masterVolume,
    theme = 'motec',
    onSpaceChange,
    onExhaustChange,
    onReverbChange,
    onTurboGainChange,
    onMasterVolumeChange,
  }: AudioScopeProps) => {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const palette = THEME_META[theme];
    const hasForcedInduction = isTurbo || isSupercharged;

    useEffect(() => {
      let rafId = 0;
      const buffer = new Uint8Array(new ArrayBuffer(512));

      const draw = () => {
        const canvas = canvasRef.current;
        if (canvas) {
          const ctx = canvas.getContext('2d');
          if (ctx) {
            const { width, height } = canvas;
            ctx.fillStyle = palette.scopeBg;
            ctx.fillRect(0, 0, width, height);

            ctx.strokeStyle = palette.scopeGrid;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(0, height / 2);
            ctx.lineTo(width, height / 2);
            ctx.stroke();

            const hasSignal = isStarted && audioRef.current?.getWaveformData(buffer);
            ctx.strokeStyle = hasSignal ? palette.scopeTrace : palette.scopeIdle;
            ctx.lineWidth = 1.75;
            ctx.beginPath();

            const sliceWidth = width / buffer.length;
            for (let i = 0; i < buffer.length; i++) {
              const v = hasSignal ? buffer[i] / 128.0 : 1.0;
              const y = (v * height) / 2;
              if (i === 0) ctx.moveTo(0, y);
              else ctx.lineTo(i * sliceWidth, y);
            }
            ctx.stroke();
          }
        }
        rafId = requestAnimationFrame(draw);
      };

      rafId = requestAnimationFrame(draw);
      return () => cancelAnimationFrame(rafId);
    }, [audioRef, isStarted, palette]);

    return (
      <div className="w-full h-full bg-[var(--bg-panel)] rounded-[var(--radius-panel)] border border-[var(--border-subtle)] p-3.5 flex flex-col justify-between gap-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[var(--text-primary)] font-mono text-[11px] font-bold uppercase tracking-widest">
            Exhaust Acoustic DSP
          </span>
          <div className="flex items-center gap-1 bg-[var(--bg-well)] p-0.5 rounded-[var(--radius-control)] border border-[var(--border-subtle)]">
            {(['outdoor', 'garage', 'tunnel'] as AcousticSpace[]).map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={space === s}
                onClick={() => onSpaceChange(s)}
                className={`px-2 py-0.5 rounded-[var(--radius-control)] font-mono text-[10px] font-bold uppercase transition-colors cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:outline-none ${
                  space === s
                    ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                {s}
              </button>
            ))}
          </div>
        </div>

        <canvas
          ref={canvasRef}
          width={560}
          height={64}
          className="w-full h-16 rounded-[var(--radius-control)] border border-[var(--border-subtle)]"
        />

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <label className="flex flex-col gap-1 font-mono text-[10px] text-[var(--text-secondary)]">
            <div className="flex justify-between">
              <span>VALVE</span>
              <span className="text-[var(--text-primary)] font-semibold tabular-nums">
                {Math.round(((exhaustOpen - 0.3) / 1.5) * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0.3}
              max={1.8}
              step={0.05}
              value={exhaustOpen}
              onChange={(e) => onExhaustChange(parseFloat(e.target.value))}
              className="accent-[var(--accent)] cursor-pointer"
            />
          </label>

          <label className="flex flex-col gap-1 font-mono text-[10px] text-[var(--text-secondary)]">
            <div className="flex justify-between">
              <span>SPACE</span>
              <span
                className={`font-semibold tabular-nums ${
                  space === 'outdoor' ? 'text-[var(--text-muted)]' : 'text-[var(--text-primary)]'
                }`}
              >
                {space === 'outdoor' ? 'DRY' : `${Math.round((reverbMix / 0.45) * 100)}%`}
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={0.45}
              step={0.02}
              disabled={space === 'outdoor'}
              value={reverbMix}
              onChange={(e) => onReverbChange(parseFloat(e.target.value))}
              className="accent-[var(--accent)] cursor-pointer disabled:opacity-30"
            />
          </label>

          <label className="flex flex-col gap-1 font-mono text-[10px] text-[var(--text-secondary)]">
            <div className="flex justify-between">
              <span>{isSupercharged ? 'SC WHINE' : 'TURBO'}</span>
              <span
                className={`tabular-nums font-semibold ${
                  hasForcedInduction ? 'text-[var(--text-primary)]' : 'text-[var(--text-muted)]'
                }`}
              >
                {hasForcedInduction ? `${Math.round(turboGain * 100)}%` : 'N/A'}
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={2}
              step={0.05}
              disabled={!hasForcedInduction}
              value={turboGain}
              onChange={(e) => onTurboGainChange(parseFloat(e.target.value))}
              className="accent-[var(--accent)] cursor-pointer disabled:opacity-30"
            />
          </label>

          <label className="flex flex-col gap-1 font-mono text-[10px] text-[var(--text-secondary)]">
            <div className="flex justify-between">
              <span>MASTER</span>
              <span className="text-[var(--text-primary)] font-semibold tabular-nums">
                {Math.round(masterVolume * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.02}
              value={masterVolume}
              onChange={(e) => onMasterVolumeChange(parseFloat(e.target.value))}
              className="accent-[var(--accent)] cursor-pointer"
            />
          </label>
        </div>
      </div>
    );
  }
);
