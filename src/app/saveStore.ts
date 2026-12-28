import type { GameConfig, RunState } from '../simulation/types';
import { deserializeRunState, serializeRunState } from '../simulation/save';
import {
  deserializeSettings,
  serializeSettings,
  type VolumeSettings,
} from './settingsModel';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export function createMemoryStorage(): StorageLike {
  const data = new Map<string, string>();
  return {
    getItem(key: string): string | null {
      return data.has(key) ? (data.get(key) ?? null) : null;
    },
    setItem(key: string, value: string): void {
      data.set(key, value);
    },
    removeItem(key: string): void {
      data.delete(key);
    },
  };
}

/**
 * Resolves browser localStorage with a write probe, falling back to in-memory
 * storage when localStorage is unavailable (private mode, disabled storage or a
 * non-browser environment). Browser storage access stays inside this module.
 */
export function createBrowserStorage(
  fallback: StorageLike = createMemoryStorage(),
): StorageLike {
  try {
    if (typeof window === 'undefined') return fallback;
    const storage = window.localStorage;
    if (!storage) return fallback;
    const probeKey = 'beltborn.storage-probe';
    storage.setItem(probeKey, '1');
    storage.removeItem(probeKey);
    return storage;
  } catch {
    return fallback;
  }
}

export const SAVE_STORAGE_KEY = 'beltborn.save';
export const SETTINGS_STORAGE_KEY = 'beltborn.settings';

export type LoadSaveResult =
  | { status: 'empty' }
  | { status: 'loaded'; state: RunState; savedAt: string }
  | { status: 'discarded'; message: string };

export class SaveStore {
  constructor(
    private readonly storage: StorageLike,
    private readonly config?: GameConfig,
  ) {}

  loadSave(): LoadSaveResult {
    let raw: string | null;
    try {
      raw = this.storage.getItem(SAVE_STORAGE_KEY);
    } catch {
      this.clearSave();
      return {
        status: 'discarded',
        message: 'Saved game could not be read; the save was discarded.',
      };
    }
    if (raw === null) return { status: 'empty' };

    const result = deserializeRunState(raw, this.config);
    if (result.ok) {
      return { status: 'loaded', state: result.state, savedAt: result.savedAt };
    }
    this.clearSave();
    return { status: 'discarded', message: result.message };
  }

  writeSave(state: RunState, savedAt?: string): boolean {
    try {
      const serialized =
        savedAt === undefined
          ? serializeRunState(state)
          : serializeRunState(state, savedAt);
      this.storage.setItem(SAVE_STORAGE_KEY, serialized);
      return true;
    } catch {
      return false;
    }
  }

  hasSave(): boolean {
    try {
      return this.storage.getItem(SAVE_STORAGE_KEY) !== null;
    } catch {
      return false;
    }
  }

  clearSave(): void {
    try {
      this.storage.removeItem(SAVE_STORAGE_KEY);
    } catch {
      // Ignore storage removal failures.
    }
  }

  loadSettings(defaults: VolumeSettings): VolumeSettings {
    try {
      return deserializeSettings(this.storage.getItem(SETTINGS_STORAGE_KEY), defaults);
    } catch {
      return deserializeSettings(null, defaults);
    }
  }

  writeSettings(settings: VolumeSettings): boolean {
    try {
      this.storage.setItem(SETTINGS_STORAGE_KEY, serializeSettings(settings));
      return true;
    } catch {
      return false;
    }
  }
}
