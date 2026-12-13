import { describe, it, expect } from 'vitest';
import {
  BEST_RECORDS_STORAGE_KEY,
  DEFAULT_SETTINGS,
  loadBestRecords,
  loadSettings,
  mergeBestRecord,
  saveBestRecords,
  saveSettings,
  SETTINGS_STORAGE_KEY,
  type PersistedSettings,
} from './storage';

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (key: string) => map.get(key) ?? null,
    key: (index: number) => Array.from(map.keys())[index] ?? null,
    removeItem: (key: string) => {
      map.delete(key);
    },
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
  };
}

function createThrowingStorage(): Storage {
  const fail = () => {
    throw new Error('storage blocked');
  };
  return {
    length: 0,
    clear: fail,
    getItem: fail,
    key: fail,
    removeItem: fail,
    setItem: fail,
  };
}

describe('storage utilities', () => {
  it('returns DEFAULT_SETTINGS when storage is null, empty, or throws', () => {
    expect(loadSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(loadSettings(createMemoryStorage())).toEqual(DEFAULT_SETTINGS);
    expect(loadSettings(createThrowingStorage())).toEqual(DEFAULT_SETTINGS);
  });

  it('round-trips valid PersistedSettings', () => {
    const store = createMemoryStorage();
    const custom: PersistedSettings = {
      engineType: 'V10',
      driveMode: 'race',
      autoTransmission: false,
      autoClutch: false,
      tcsEnabled: false,
      hapticsEnabled: true,
      dynoLight: true,
      space: 'tunnel',
      exhaustOpen: 1.5,
      reverbMix: 0.36,
      turboGain: 1.4,
      masterVolume: 0.6,
    };

    saveSettings(custom, store);
    expect(loadSettings(store)).toEqual(custom);
  });

  it('sanitizes malformed JSON, invalid enums, and out-of-range numbers', () => {
    const store = createMemoryStorage();

    store.setItem(SETTINGS_STORAGE_KEY, '{not-valid-json');
    expect(loadSettings(store)).toEqual(DEFAULT_SETTINGS);

    store.setItem(
      SETTINGS_STORAGE_KEY,
      JSON.stringify({
        engineType: 'Nuclear-Turbine',
        driveMode: 'ludicrous',
        autoTransmission: 'yes',
        space: 'underwater',
        exhaustOpen: 99,
        reverbMix: -5,
        turboGain: Number.NaN,
        masterVolume: 2.5,
      })
    );

    const loaded = loadSettings(store);
    expect(loaded.engineType).toBe(DEFAULT_SETTINGS.engineType);
    expect(loaded.driveMode).toBe(DEFAULT_SETTINGS.driveMode);
    expect(loaded.autoTransmission).toBe(DEFAULT_SETTINGS.autoTransmission);
    expect(loaded.space).toBe(DEFAULT_SETTINGS.space);
    expect(loaded.exhaustOpen).toBe(1.8);
    expect(loaded.reverbMix).toBe(0);
    expect(loaded.turboGain).toBe(DEFAULT_SETTINGS.turboGain);
    expect(loaded.masterVolume).toBe(1.0);
  });

  it('merges personal best times and persists valid engine records', () => {
    const store = createMemoryStorage();

    const r1 = mergeBestRecord({}, 'V10', 3.42, null);
    expect(r1.changed).toBe(true);
    expect(r1.next['V10']).toEqual({ best0to100: 3.42, best0to200: null });

    // Slower time should not overwrite PB
    const r2 = mergeBestRecord(r1.next, 'V10', 3.85, 9.95);
    expect(r2.changed).toBe(true);
    expect(r2.next['V10']).toEqual({ best0to100: 3.42, best0to200: 9.95 });

    // Identical or slower times yield changed = false
    const r3 = mergeBestRecord(r2.next, 'V10', 3.42, 10.5);
    expect(r3.changed).toBe(false);

    saveBestRecords(r2.next, store);
    // Inject an invalid engine record to verify filtering
    const raw = JSON.parse(store.getItem(BEST_RECORDS_STORAGE_KEY)!);
    raw['Fake-Engine'] = { best0to100: 1.0, best0to200: 2.0 };
    store.setItem(BEST_RECORDS_STORAGE_KEY, JSON.stringify(raw));

    expect(loadBestRecords(store)).toEqual({
      V10: { best0to100: 3.42, best0to200: 9.95 },
    });
  });
});
