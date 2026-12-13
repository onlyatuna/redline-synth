import React, { useState, useEffect, useRef, memo } from 'react';

interface ThrottleProps {
  value: number;
  onChange: (val: number) => void;
  onDragChange?: (dragging: boolean) => void;
  label?: string;
  accentColor?: string;
  keyHint?: string;
  biteZone?: boolean;
  widthClass?: string;
}

export const Throttle = memo(
  ({
    value,
    onChange,
    onDragChange,
    label = 'Throttle',
    accentColor = '#ff4d00',
    keyHint,
    biteZone = false,
    widthClass = 'w-12 xl:w-14',
  }: ThrottleProps) => {
    const containerRef = useRef<HTMLDivElement>(null);
    const [isDragging, setIsDragging] = useState(false);
    const isMouseDraggingRef = useRef(false);
    const activeTouchIdRef = useRef<number | null>(null);

    const updateValue = (clientY: number) => {
      if (!containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      const y = Math.max(0, Math.min(clientY - rect.top, rect.height));
      const val = 1 - y / rect.height;
      onChange(val);
    };

    useEffect(() => {
      const handleMouseUp = () => {
        if (isMouseDraggingRef.current) {
          isMouseDraggingRef.current = false;
          if (activeTouchIdRef.current === null) {
            setIsDragging(false);
            onDragChange?.(false);
            onChange(0);
          }
        }
      };
      const handleMouseMove = (e: MouseEvent) => {
        if (isMouseDraggingRef.current) updateValue(e.clientY);
      };
      const findTouch = (list: TouchList, id: number): Touch | null => {
        for (let i = 0; i < list.length; i++) {
          if (list[i].identifier === id) return list[i];
        }
        return null;
      };
      const handleTouchMove = (e: TouchEvent) => {
        if (activeTouchIdRef.current === null) return;
        const t = findTouch(e.touches, activeTouchIdRef.current);
        if (t) {
          e.preventDefault();
          updateValue(t.clientY);
        }
      };
      const handleTouchEnd = (e: TouchEvent) => {
        if (activeTouchIdRef.current === null) return;
        const t = findTouch(e.changedTouches, activeTouchIdRef.current);
        if (t) {
          activeTouchIdRef.current = null;
          if (!isMouseDraggingRef.current) {
            setIsDragging(false);
            onDragChange?.(false);
            onChange(0);
          }
        }
      };

      window.addEventListener('mouseup', handleMouseUp);
      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('touchend', handleTouchEnd);
      window.addEventListener('touchcancel', handleTouchEnd);
      window.addEventListener('touchmove', handleTouchMove, { passive: false });

      return () => {
        window.removeEventListener('mouseup', handleMouseUp);
        window.removeEventListener('mousemove', handleMouseMove);
        window.removeEventListener('touchend', handleTouchEnd);
        window.removeEventListener('touchcancel', handleTouchEnd);
        window.removeEventListener('touchmove', handleTouchMove);
      };
    }, [isDragging, onChange, onDragChange]);

    return (
      <div className="flex flex-col items-center gap-1.5 select-none">
        <div className="flex flex-col items-center gap-0.5">
          <div className="font-mono text-[10px] font-semibold uppercase tracking-widest text-[var(--text-secondary)]">
            {label}
          </div>
          {keyHint && (
            <kbd className="px-1.5 py-0.5 rounded-[var(--radius-control)] bg-[var(--bg-control)] border border-[var(--border-subtle)] font-mono text-[9px] text-[var(--text-muted)] tracking-wider">
              {keyHint}
            </kbd>
          )}
        </div>
        <div
          ref={containerRef}
          className={`relative ${widthClass} h-36 xl:h-40 2xl:h-48 bg-[var(--bg-well)] rounded-[var(--radius-control)] border border-[var(--border-subtle)] overflow-hidden cursor-ns-resize touch-none`}
          onMouseDown={(e) => {
            isMouseDraggingRef.current = true;
            setIsDragging(true);
            onDragChange?.(true);
            updateValue(e.clientY);
          }}
          onTouchStart={(e) => {
            if (activeTouchIdRef.current !== null) return;
            const t = e.changedTouches[0];
            if (!t) return;
            activeTouchIdRef.current = t.identifier;
            setIsDragging(true);
            onDragChange?.(true);
            updateValue(t.clientY);
          }}
        >
          {biteZone && (
            <div className="absolute w-full h-14 bg-[var(--warn)]/15 top-14 border-y border-[var(--warn)]/40 z-10 pointer-events-none" />
          )}
          <div
            className="absolute inset-x-0 bottom-0 opacity-20"
            style={{
              height: `${value * 100}%`,
              backgroundColor: accentColor,
            }}
          />

          <div
            className="absolute left-1 right-1 h-6 bg-[var(--bg-control)] border-2 rounded-[var(--radius-control)] flex items-center justify-center"
            style={{
              bottom: `calc(${value * 100}% - 12px)`,
              borderColor: accentColor,
            }}
          >
            <div
              className="w-6 h-0.5 rounded-full"
              style={{ backgroundColor: accentColor }}
            />
          </div>
        </div>
        <div className="font-mono text-xs tabular-nums font-semibold" style={{ color: accentColor }}>
          {Math.round(value * 100)}%
        </div>
      </div>
    );
  }
);
