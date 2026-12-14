import { useEffect, useRef } from 'react';
import type { ClusterTheme } from '../../theme';

export interface ClusterProps {
  engineId: string;
  rpm: number;
  speed: number;
  redline: number;
  balanceFactor: number;
  gear: string;
  isFuelCut: boolean;
  isTurbo: boolean;
  boostBar: number;
  exhaustTempC: number;
  gForce: number;
  aspirationTag: string;
  theme: ClusterTheme;
  isPowerOn?: boolean;
  gaugeSweep?: number;
  engineTempC?: number;
  autoTransmission?: boolean;
}

export const CLUSTER_NAME_MAP: Record<string, string> = {
  'Inline-3': 'GR YARIS TFT',
  'Boxer-4': 'STI RED DIAL',
  V4: 'PANIGALE TFT',
  'Inline-6': 'E46 M3 AMBER',
  V6: '350Z 3-POD',
  'V8-CrossPlane': 'C7 TRACK TFT',
  'V8-FlatPlane': '458 GIALLO',
  V10: 'LFA RING',
  V12: '812 ROSSO',
  'W-Engine': 'CHIRON 500',
  'V8-Supercharged': 'SRT HELLCAT',
  'Rotary-4': '787B STACK',
};

export function useSpringNeedle(
  value: number,
  maxVal: number,
  redline: number,
  balanceFactor: number,
  startAngle: number,
  angleRange: number,
  enableJitter: boolean,
  isDigital = false
) {
  const needleRef = useRef<HTMLDivElement>(null);
  const velocityRef = useRef(0);
  const positionRef = useRef(startAngle);
  const lastUpdateRef = useRef(performance.now());

  const valRef = useRef(value);
  const maxRef = useRef(maxVal);
  const redlineRef = useRef(redline);
  const balanceRef = useRef(balanceFactor);
  const jitterRef = useRef(enableJitter);
  const digitalRef = useRef(isDigital);

  valRef.current = value;
  maxRef.current = maxVal;
  redlineRef.current = redline;
  balanceRef.current = balanceFactor;
  jitterRef.current = enableJitter;
  digitalRef.current = isDigital;

  useEffect(() => {
    velocityRef.current = 0;
  }, [maxVal, redline]);

  useEffect(() => {
    let animationFrame: number;
    const minAngle = startAngle - 4;
    const maxAngle = startAngle + angleRange + 6;

    const updateNeedle = () => {
      const now = performance.now();
      const dt = Math.min((now - lastUpdateRef.current) / 1000, 0.05);
      lastUpdateRef.current = now;

      const curVal = valRef.current;
      const curMax = Math.max(1, maxRef.current);
      const curRedline = redlineRef.current;
      const clamped = Math.min(Math.max(curVal, 0), curMax);
      const targetAngle = startAngle + (clamped / curMax) * angleRange;

      let jitter = 0;
      if (jitterRef.current && curVal >= curRedline - 50) {
        const stability = 1.0 - balanceRef.current;
        jitter = (Math.random() - 0.5) * (curVal / curRedline) * 5.0 * stability;
      }

      const stiffness = digitalRef.current ? 1400 : 420;
      const damping = digitalRef.current ? 74 : 36;
      const steps = Math.max(1, Math.ceil(dt / 0.008));
      const subDt = dt / steps;

      for (let i = 0; i < steps; i++) {
        const error = targetAngle + jitter - positionRef.current;
        const acceleration = error * stiffness - velocityRef.current * damping;
        velocityRef.current += acceleration * subDt;
        positionRef.current += velocityRef.current * subDt;

        if (positionRef.current < minAngle) {
          positionRef.current = minAngle;
          velocityRef.current = 0;
        } else if (positionRef.current > maxAngle) {
          positionRef.current = maxAngle;
          velocityRef.current = 0;
        }
      }

      if (needleRef.current) {
        needleRef.current.style.transform = `rotate(${positionRef.current}deg)`;
      }
      animationFrame = requestAnimationFrame(updateNeedle);
    };

    animationFrame = requestAnimationFrame(updateNeedle);
    return () => cancelAnimationFrame(animationFrame);
  }, [startAngle, angleRange]);

  return needleRef;
}

export function buildMinorTicks(
  minVal: number,
  maxVal: number,
  majorStep: number,
  subdivisions: number
): { value: number; isHalf: boolean }[] {
  if (majorStep <= 0 || subdivisions <= 1) return [];
  const step = majorStep / subdivisions;
  const result: { value: number; isHalf: boolean }[] = [];
  const totalSteps = Math.floor((maxVal - minVal) / step + 1e-6);

  for (let i = 1; i <= totalSteps; i++) {
    if (i % subdivisions === 0) continue;
    const value = minVal + i * step;
    if (value > maxVal + 1e-6) break;
    const isHalf = subdivisions % 2 === 0 && i % (subdivisions / 2) === 0;
    result.push({ value, isHalf });
  }
  return result;
}
