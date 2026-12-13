import React, { useMemo, memo } from 'react';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ReferenceDot,
} from 'recharts';
import { ENGINES } from '../data/engines';
import { calculateEngineTorque, calculateHorsepower } from '../utils/engineUtils';
import { THEME_META, type ClusterTheme } from '../theme';

interface TorqueCurveChartProps {
  engineType: string;
  currentRpm: number;
  theme?: ClusterTheme;
}

export const TorqueCurveChart = memo(
  ({ engineType, currentRpm, theme = 'motec' }: TorqueCurveChartProps) => {
    const engine = ENGINES[engineType];
    const palette = THEME_META[theme];

    const data = useMemo(() => {
      if (!engine) return [];
      const points = [];
      const step = Math.max(200, Math.round(engine.redline / 35 / 50) * 50);
      for (let rpm = 0; rpm <= engine.redline + 400; rpm += step) {
        const torque = Math.max(0, calculateEngineTorque(engineType, rpm, engine, 1.0, true));
        const hp = calculateHorsepower(torque, rpm);
        points.push({
          rpm,
          torque: Math.round(torque),
          hp: Math.round(hp),
        });
      }
      return points;
    }, [engineType, engine]);

    const { peakTorque, peakHp } = useMemo(() => {
      let maxT = 0;
      let maxP = 0;
      for (const pt of data) {
        if (pt.torque > maxT) maxT = pt.torque;
        if (pt.hp > maxP) maxP = pt.hp;
      }
      return { peakTorque: maxT, peakHp: maxP };
    }, [data]);

    const currentTorque = useMemo(() => {
      if (!engine) return 0;
      return Math.max(0, calculateEngineTorque(engineType, currentRpm, engine, 1.0, true));
    }, [engineType, currentRpm, engine]);

    if (!engine) return null;

    return (
      <div className="w-full h-full min-h-[195px] bg-[var(--bg-panel)] rounded-[var(--radius-panel)] border border-[var(--border-subtle)] p-3.5 flex flex-col">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="text-[var(--text-primary)] font-mono text-[11px] font-bold uppercase tracking-widest">
              Dyno Curve
            </span>
            <span className="text-[var(--text-muted)] font-mono text-[10px] truncate">
              {engine.referenceCar}
            </span>
          </div>
          <div className="flex items-center gap-3 font-mono text-[11px] tabular-nums font-semibold">
            <span style={{ color: palette.torqueStroke }}>— {peakTorque} Nm</span>
            <span style={{ color: palette.hpStroke }}>— {peakHp} PS</span>
          </div>
        </div>

        <div className="flex-1 min-h-[135px] w-full relative">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data} margin={{ top: 6, right: 4, left: 2, bottom: 0 }}>
              <defs>
                <linearGradient id="colorTorque" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor={palette.torqueStroke} stopOpacity={0.22} />
                  <stop offset="95%" stopColor={palette.torqueStroke} stopOpacity={0} />
                </linearGradient>
                <linearGradient id="colorHp" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor={palette.hpStroke} stopOpacity={0.18} />
                  <stop offset="95%" stopColor={palette.hpStroke} stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke={palette.chartGrid} vertical={false} />
              <XAxis
                dataKey="rpm"
                stroke={palette.chartAxis}
                tick={{ fill: palette.chartAxis, fontSize: 10, fontFamily: 'var(--font-mono)' }}
                tickFormatter={(val) => `${(val / 1000).toFixed(1)}k`}
                domain={[0, 'dataMax']}
                type="number"
              />
              <YAxis
                yAxisId="torque"
                stroke={palette.chartAxis}
                tick={{ fill: palette.torqueStroke, fontSize: 10, fontFamily: 'var(--font-mono)' }}
                domain={[0, 'auto']}
                width={46}
              />
              <YAxis
                yAxisId="hp"
                orientation="right"
                stroke={palette.chartAxis}
                tick={{ fill: palette.hpStroke, fontSize: 10, fontFamily: 'var(--font-mono)' }}
                domain={[0, 'auto']}
                width={42}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: palette.tooltipBg,
                  borderColor: palette.tooltipBorder,
                  borderRadius: '4px',
                  fontFamily: 'var(--font-mono)',
                  fontSize: '11px',
                  color: palette.tooltipText,
                }}
                labelStyle={{ color: palette.chartAxis }}
                formatter={(value, name) => [
                  name === 'torque' ? `${value ?? 0} Nm` : `${value ?? 0} PS`,
                  name === 'torque' ? 'Torque' : 'Power',
                ]}
                labelFormatter={(label) => `${label ?? ''} RPM`}
              />
              <Area
                yAxisId="torque"
                type="monotone"
                dataKey="torque"
                stroke={palette.torqueStroke}
                strokeWidth={2}
                fillOpacity={1}
                fill="url(#colorTorque)"
                isAnimationActive={false}
              />
              <Area
                yAxisId="hp"
                type="monotone"
                dataKey="hp"
                stroke={palette.hpStroke}
                strokeWidth={1.75}
                fillOpacity={1}
                fill="url(#colorHp)"
                isAnimationActive={false}
              />
              {currentRpm <= engine.redline + 400 && (
                <ReferenceDot
                  yAxisId="torque"
                  x={currentRpm}
                  y={currentTorque}
                  r={4.5}
                  fill={palette.hpStroke}
                  stroke={palette.tooltipBg}
                  strokeWidth={1.5}
                />
              )}
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>
    );
  }
);
