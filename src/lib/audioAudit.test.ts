import { afterAll, describe, expect, it } from 'vitest';
import { ENGINES } from '../data/engines';
import { getCrankProfile } from '../utils/engineUtils';
import { buildVoiceSpec, VOICE_FLAGS } from './engineWorklet';
import {
  analyzeSignal,
  formatAuditSummary,
  loadAuditProcessor,
  renderSignal,
  type EngineAuditRow,
} from './audioAudit';

const SR = 48000;
const auditRows: EngineAuditRow[] = [];

describe('Offline DSP spectral & whistle audit', () => {
  afterAll(() => {
    if (
      auditRows.length > 0 &&
      (process.env.AUDIT_REPORT === '1' ||
        process.argv.some((arg) => arg.includes('audioAudit')))
    ) {
      console.log('\n' + formatAuditSummary(auditRows) + '\n');
    }
  });

  it('audits starter cranking, idle, WOT, and L/R balance across all 12 engines', () => {
    const Processor = loadAuditProcessor(SR);

    for (const engine of Object.values(ENGINES)) {
      const spec = buildVoiceSpec(engine);
      const { crankRpm } = getCrankProfile(engine);

      const crankProc = new Processor({ processorOptions: spec });
      const crankSig = renderSignal(crankProc, Math.round(SR * 0.45), {
        rpm: crankRpm,
        throttle: 0,
        flags: VOICE_FLAGS.STARTER,
      });
      const crank = analyzeSignal(crankSig.left, crankSig.right, SR);
      expect(crank.peak).toBeLessThan(1.48);
      expect(Math.abs(crank.dcOffset)).toBeLessThan(0.02);
      expect(crank.bandWhistleDb(600, 5000)).toBeLessThan(28);
      expect(crank.bandEnergyRatio(30, 350)).toBeGreaterThan(0.015);

      const runProc = new Processor({ processorOptions: spec });
      const idleSig = renderSignal(runProc, Math.round(SR * 0.35), {
        rpm: engine.idle,
        throttle: 0.05,
        load: 0.05,
      });
      const idle = analyzeSignal(idleSig.left, idleSig.right, SR);
      expect(idle.rmsDb).toBeGreaterThan(-48);
      expect(idle.peak).toBeLessThanOrEqual(1.5);
      expect(Math.abs(idle.dcOffset)).toBeLessThan(0.02);

      const wotSig = renderSignal(runProc, Math.round(SR * 0.35), {
        rpm: engine.redline * 0.78,
        throttle: 1.0,
        load: 0.85,
        boost: engine.turbo || engine.supercharged ? 0.9 : 0,
      });
      const wot = analyzeSignal(wotSig.left, wotSig.right, SR);
      expect(wot.rmsDb).toBeGreaterThan(-40);
      expect(wot.peak).toBeLessThanOrEqual(1.5);
      expect(Math.abs(wot.dcOffset)).toBeLessThan(0.02);

      if (engine.layout === 'inline' || engine.layout === 'rotary') {
        expect(Math.abs(wot.lrBalanceDb)).toBeLessThan(0.6);
      }

      if (['V10', 'V12', 'V4', 'Rotary-4'].includes(engine.id)) {
        const hiSig = renderSignal(runProc, Math.round(SR * 0.25), {
          rpm: engine.redline * 0.85,
          throttle: 1.0,
          load: 0.9,
        });
        const hi = analyzeSignal(hiSig.left, hiSig.right, SR);
        expect(hi.bandEnergyRatio(1800, 6000)).toBeGreaterThan(0.0003);
      }

      auditRows.push({
        engineId: engine.id,
        crankWhistleDb: crank.bandWhistleDb(600, 5000),
        crankLowRatio: crank.bandEnergyRatio(30, 350),
        idleRmsDb: idle.rmsDb,
        wotRmsDb: wot.rmsDb,
        wotCentroidHz: wot.spectralCentroidHz,
        lrBalanceDb: wot.lrBalanceDb,
        peak: Math.max(crank.peak, idle.peak, wot.peak),
      });
    }
  });

  it('keeps supercharger idle quiet and adds linear WOT whine for V8-Supercharged', () => {
    const Processor = loadAuditProcessor(SR);
    const spec = buildVoiceSpec(ENGINES['V8-Supercharged']);

    const idleProc = new Processor({ processorOptions: spec });
    const idleSig = renderSignal(idleProc, Math.round(SR * 0.3), {
      rpm: ENGINES['V8-Supercharged'].idle,
      throttle: 0,
      boost: 0,
    });
    const idle = analyzeSignal(idleSig.left, idleSig.right, SR);
    expect(idle.bandWhistleDb(1200, 5000)).toBeLessThan(26);

    const wotWithSc = new Processor({ processorOptions: spec });
    const withScSig = renderSignal(wotWithSc, Math.round(SR * 0.3), {
      rpm: 5500,
      throttle: 1.0,
      load: 0.85,
      boost: 0.8,
    });
    const withSc = analyzeSignal(withScSig.left, withScSig.right, SR);

    const wotNoSc = new Processor({ processorOptions: spec });
    wotNoSc.port.onmessage?.({ data: { type: 'tune', turboGain: 0 } });
    const noScSig = renderSignal(wotNoSc, Math.round(SR * 0.3), {
      rpm: 5500,
      throttle: 1.0,
      load: 0.85,
      boost: 0.8,
    });
    const noSc = analyzeSignal(noScSig.left, noScSig.right, SR);

    expect(withSc.bandEnergyRatio(1200, 3500)).toBeGreaterThan(noSc.bandEnergyRatio(1200, 3500));
  });

  it('produces click-free broadband stereo tire squeal without pure-sine whistle', () => {
    const Processor = loadAuditProcessor(SR);
    const proc = new Processor({ processorOptions: buildVoiceSpec(ENGINES['V8-Supercharged']) });

    const sig = renderSignal(proc, Math.round(SR * 0.35), (b) => ({
      rpm: 0,
      throttle: 0,
      tireSlip: b < 8 ? 0 : 0.65,
    }));
    const metrics = analyzeSignal(sig.left, sig.right, SR);
    expect(metrics.rmsL).toBeGreaterThan(0.01);
    expect(metrics.rmsR).toBeGreaterThan(0.01);
    expect(metrics.maxStepDelta).toBeLessThan(0.35);
    expect(metrics.bandWhistleDb(800, 4500)).toBeLessThan(28);
  });

  it('transitions FUEL_CUT smoothly without digital step clicks', () => {
    const Processor = loadAuditProcessor(SR);
    const proc = new Processor({ processorOptions: buildVoiceSpec(ENGINES['V8-CrossPlane']) });

    const sig = renderSignal(proc, Math.round(SR * 0.3), (b) => ({
      rpm: 5000,
      throttle: 0.9,
      load: 0.7,
      flags: b >= 20 && b < 45 ? VOICE_FLAGS.FUEL_CUT : 0,
    }));
    const metrics = analyzeSignal(sig.left, sig.right, SR);
    expect(metrics.maxStepDelta).toBeLessThan(0.45);
    expect(metrics.peak).toBeLessThanOrEqual(1.5);
  });

  it('differentiates Chiron muffled upshift brap from Panigale V4 sharp snap', () => {
    const Processor = loadAuditProcessor(SR);

    const wProc = new Processor({ processorOptions: buildVoiceSpec(ENGINES['W-Engine']) });
    wProc.port.onmessage?.({ data: { type: 'upshiftBrap', intensity: 0.9 } });
    const wSig = renderSignal(wProc, Math.round(SR * 0.12), { rpm: 0, throttle: 0 });
    const wMetrics = analyzeSignal(wSig.left, wSig.right, SR);

    const v4Proc = new Processor({ processorOptions: buildVoiceSpec(ENGINES['V4']) });
    v4Proc.port.onmessage?.({ data: { type: 'upshiftBrap', intensity: 0.9 } });
    const v4Sig = renderSignal(v4Proc, Math.round(SR * 0.12), { rpm: 0, throttle: 0 });
    const v4Metrics = analyzeSignal(v4Sig.left, v4Sig.right, SR);

    expect(wMetrics.spectralCentroidHz).toBeLessThan(v4Metrics.spectralCentroidHz);

    // 3-voice pop polyphony + bark stress check
    v4Proc.port.onmessage?.({ data: { type: 'pop', intensity: 1.2 } });
    v4Proc.port.onmessage?.({ data: { type: 'pop', intensity: 1.2 } });
    v4Proc.port.onmessage?.({ data: { type: 'pop', intensity: 1.2 } });
    v4Proc.port.onmessage?.({ data: { type: 'startupBark', intensity: 1.1 } });
    const burstSig = renderSignal(v4Proc, Math.round(SR * 0.15), { rpm: 4000, throttle: 0.5 });
    const burst = analyzeSignal(burstSig.left, burstSig.right, SR);
    expect(burst.peak).toBeLessThanOrEqual(1.5);
  });
});
