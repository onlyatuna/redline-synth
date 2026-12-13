import { ENGINES } from '../data/engines';
import type { AcousticSpace } from '../lib/AudioEngine';
import type { DriveMode } from './transmission';

export const SETTINGS_STORAGE_KEY = 'engine-sim:settings:v1';
export const BEST_RECORDS_STORAGE_KEY = 'engine-sim:best-records:v1';

export interface PersistedSettings {
  engineType: string;
  driveMode: DriveMode;
  autoTransmission: boolean;
  autoClutch: boolean;
  tcsEnabled: boolean;
  hapticsEnabled: boolean;
  dynoLight: boolean;
  space: AcousticSpace;
  exhaustOpen: number;
  reverbMix: number;
  turboGain: number;
  masterVolume: number;
}

export const DEFAULT_SETTINGS: PersistedSettings = {
  engineType: 'V8-CrossPlane',
  driveMode: 'sport',
  autoTransmission: true,
  autoClutch: true,
  tcsEnabled: true,
  hapticsEnabled: false,
  dynoLight: false,
  space: 'garage',
  exhaustOpen: 0.8,
  reverbMix: 0.16,
  turboGain: 1.0,
  masterVolume: 0.75,
};

export interface EngineBestRecord {
  best0to100: number | null;
  best0to200: number | null;
}

export type BestRecords = Record<string, EngineBestRecord>;

const VALID_DRIVE_MODES = new Set<DriveMode>(['comfort', 'sport', 'race']);
const VALID_SPACES = new Set<AcousticSpace>(['outdoor', 'garage', 'tunnel']);

function resolveStorage(storage?: Storage | null): Storage | null {
  if (storage !== undefined) return storage;
  try {
    return typeof globalThis.localStorage !== 'undefined' ? globalThis.localStorage : null;
  } catch {
    return null;
  }
}

function clampFinite(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

function asBoolean(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

export function loadSettings(storage?: Storage | null): PersistedSettings {
  const store = resolveStorage(storage);
  if (!store) return { ...DEFAULT_SETTINGS };

  try {
    const raw = store.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return { ...DEFAULT_SETTINGS };

    return {
      engineType:
        typeof parsed.engineType === 'string' && parsed.engineType in ENGINES
          ? parsed.engineType
          : DEFAULT_SETTINGS.engineType,
      driveMode:
        typeof parsed.driveMode === 'string' && VALID_DRIVE_MODES.has(parsed.driveMode as DriveMode)
          ? (parsed.driveMode as DriveMode)
          : DEFAULT_SETTINGS.driveMode,
      autoTransmission: asBoolean(parsed.autoTransmission, DEFAULT_SETTINGS.autoTransmission),
      autoClutch: asBoolean(parsed.autoClutch, DEFAULT_SETTINGS.autoClutch),
      tcsEnabled: asBoolean(parsed.tcsEnabled, DEFAULT_SETTINGS.tcsEnabled),
      hapticsEnabled: asBoolean(parsed.hapticsEnabled, DEFAULT_SETTINGS.hapticsEnabled),
      dynoLight: asBoolean(parsed.dynoLight, DEFAULT_SETTINGS.dynoLight),
      space:
        typeof parsed.space === 'string' && VALID_SPACES.has(parsed.space as AcousticSpace)
          ? (parsed.space as AcousticSpace)
          : DEFAULT_SETTINGS.space,
      exhaustOpen: clampFinite(parsed.exhaustOpen, 0.3, 1.8, DEFAULT_SETTINGS.exhaustOpen),
      reverbMix: clampFinite(parsed.reverbMix, 0, 0.45, DEFAULT_SETTINGS.reverbMix),
      turboGain: clampFinite(parsed.turboGain, 0, 2.0, DEFAULT_SETTINGS.turboGain),
      masterVolume: clampFinite(parsed.masterVolume, 0, 1.0, DEFAULT_SETTINGS.masterVolume),
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: PersistedSettings, storage?: Storage | null): void {
  const store = resolveStorage(storage);
  if (!store) return;
  try {
    store.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // ignore storage quota / access errors
  }
}

function sanitizeBestTime(val: unknown): number | null {
  return typeof val === 'number' && Number.isFinite(val) && val > 0 ? val : null;
}

export function loadBestRecords(storage?: Storage | null): BestRecords {
  const store = resolveStorage(storage);
  if (!store) return {};

  try {
    const raw = store.getItem(BEST_RECORDS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return {};

    const clean: BestRecords = {};
    for (const [engineId, entry] of Object.entries(parsed)) {
      if (!(engineId in ENGINES) || !entry || typeof entry !== 'object') continue;
      const rec = entry as Record<string, unknown>;
      const best0to100 = sanitizeBestTime(rec.best0to100);
      const best0to200 = sanitizeBestTime(rec.best0to200);
      if (best0to100 !== null || best0to200 !== null) {
        clean[engineId] = { best0to100, best0to200 };
      }
    }
    return clean;
  } catch {
    return {};
  }
}

export function saveBestRecords(records: BestRecords, storage?: Storage | null): void {
  const store = resolveStorage(storage);
  if (!store) return;
  try {
    store.setItem(BEST_RECORDS_STORAGE_KEY, JSON.stringify(records));
  } catch {
    // ignore storage quota / access errors
  }
}

export function mergeBestRecord(
  records: BestRecords,
  engineId: string,
  time0to100: number | null,
  time0to200: number | null
): { next: BestRecords; changed: boolean } {
  const prev = records[engineId] ?? { best0to100: null, best0to200: null };
  let next100 = prev.best0to100;
  let next200 = prev.best0to200;
  let changed = false;

  if (
    time0to100 !== null &&
    Number.isFinite(time0to100) &&
    time0to100 > 0 &&
    (next100 === null || time0to100 < next100)
  ) {
    next100 = time0to100;
    changed = true;
  }

  if (
    time0to200 !== null &&
    Number.isFinite(time0to200) &&
    time0to200 > 0 &&
    (next200 === null || time0to200 < next200)
  ) {
    next200 = time0to200;
    changed = true;
  }

  if (!changed) return { next: records, changed: false };
  return {
    next: {
      ...records,
      [engineId]: { best0to100: next100, best0to200: next200 },
    },
    changed: true,
  };
}
