import React, { memo } from 'react';

interface GearShifterProps {
  currentGear: string;
  gears: string[];
  onChange: (gear: string) => void;
}

export const GearShifter = memo(({ currentGear, gears, onChange }: GearShifterProps) => {
  return (
    <div className="flex flex-col items-center gap-1.5">
      <div className="text-[var(--text-muted)] font-mono text-[10px] font-semibold uppercase tracking-widest">
        Gear
      </div>
      <div className="flex flex-row lg:flex-col gap-1 bg-[var(--bg-well)] p-1.5 rounded-[var(--radius-panel)] border border-[var(--border-subtle)]">
        {gears.map((gear) => {
          const isSelected = currentGear === gear;
          return (
            <button
              key={gear}
              type="button"
              aria-pressed={isSelected}
              onClick={() => onChange(gear)}
              className={`w-9 h-7 2xl:h-8 rounded-[var(--radius-control)] flex items-center justify-center font-mono text-xs font-bold transition-colors cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:outline-none ${
                isSelected
                  ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                  : 'bg-[var(--bg-control)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-control-hover)]'
              }`}
            >
              {gear}
            </button>
          );
        })}
      </div>
    </div>
  );
});
