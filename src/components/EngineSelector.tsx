import React, { memo } from 'react';
import type { EngineConfig } from '../data/engines';

interface EngineSelectorProps {
  currentEngine: string;
  engines: EngineConfig[];
  onChange: (engineId: string) => void;
}

export const EngineSelector = memo(({ currentEngine, engines, onChange }: EngineSelectorProps) => {
  return (
    <div className="h-full flex flex-col min-h-0 gap-2 w-full">
      <div className="flex items-center justify-between px-0.5 shrink-0">
        <span className="text-[var(--text-primary)] font-mono text-[11px] font-bold uppercase tracking-widest">
          Garage ({engines.length})
        </span>
        <span className="text-[10px] font-mono text-[var(--text-muted)] uppercase tracking-wider">
          Spec
        </span>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto cockpit-scroll flex flex-col gap-1 bg-[var(--bg-well)] p-1.5 rounded-[var(--radius-panel)] border border-[var(--border-subtle)]">
        {engines.map((engine) => {
          const isSelected = currentEngine === engine.id;
          const is7Dct = Object.keys(engine.gears).length >= 7;
          const isRotary = engine.strokes === 2;

          return (
            <button
              key={engine.id}
              type="button"
              aria-pressed={isSelected}
              onClick={() => onChange(engine.id)}
              className={`w-full px-2.5 py-2 rounded-[var(--radius-control)] font-mono text-left transition-colors cursor-pointer flex items-center justify-between gap-2 border focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:outline-none ${
                isSelected
                  ? 'bg-[var(--accent)] text-[var(--accent-fg)] border-transparent'
                  : 'bg-[var(--bg-panel)] text-[var(--text-secondary)] border-transparent hover:text-[var(--text-primary)] hover:bg-[var(--bg-control-hover)]'
              }`}
            >
              <div className="flex flex-col min-w-0">
                <span className="text-xs font-bold tracking-wide truncate">{engine.name}</span>
                <span
                  className={`text-[10px] truncate ${
                    isSelected ? 'opacity-90 font-medium' : 'text-[var(--text-muted)]'
                  }`}
                >
                  {engine.referenceCar}
                </span>
                <span
                  className={`text-[9px] tabular-nums truncate ${
                    isSelected ? 'opacity-80 font-semibold' : 'text-[var(--text-muted)]'
                  }`}
                >
                  {engine.peakTorqueNm} Nm · {(engine.redline / 1000).toFixed(1)}k RPM
                </span>
              </div>

              <div className="flex flex-col items-end gap-0.5 shrink-0">
                {engine.turbo && (
                  <span
                    className={`text-[9px] px-1.5 py-0.5 rounded-[var(--radius-control)] font-bold tracking-wider border ${
                      isSelected
                        ? 'border-current/30 bg-black/15'
                        : 'border-[var(--border-strong)] text-[var(--text-secondary)]'
                    }`}
                  >
                    TURBO
                  </span>
                )}
                {engine.supercharged && (
                  <span
                    className={`text-[9px] px-1.5 py-0.5 rounded-[var(--radius-control)] font-bold tracking-wider border ${
                      isSelected
                        ? 'border-current/30 bg-black/15'
                        : 'border-[var(--border-strong)] text-[var(--text-secondary)]'
                    }`}
                  >
                    SC
                  </span>
                )}
                {isRotary && (
                  <span
                    className={`text-[9px] px-1.5 py-0.5 rounded-[var(--radius-control)] font-bold tracking-wider border ${
                      isSelected
                        ? 'border-current/30 bg-black/15'
                        : 'border-[var(--border-strong)] text-[var(--text-secondary)]'
                    }`}
                  >
                    ROTARY
                  </span>
                )}
                {is7Dct && (
                  <span
                    className={`text-[9px] px-1.5 py-0.5 rounded-[var(--radius-control)] font-bold tracking-wider border ${
                      isSelected
                        ? 'border-current/30 bg-black/15'
                        : 'border-[var(--border-strong)] text-[var(--text-secondary)]'
                    }`}
                  >
                    7-DCT
                  </span>
                )}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
});
