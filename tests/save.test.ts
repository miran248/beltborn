import { describe, expect, it } from 'vitest';
import { createDefaultConfig } from '../src/config';
import { Simulation } from '../src/simulation/simulation';
import {
  SAVE_SCHEMA_VERSION,
  autoSaveShouldWrite,
  deserializeRunState,
  serializeRunState,
} from '../src/simulation/save';
import {
  SAVE_STORAGE_KEY,
  SETTINGS_STORAGE_KEY,
  SaveStore,
  createBrowserStorage,
  createMemoryStorage,
  type StorageLike,
} from '../src/app/saveStore';
import {
  SETTINGS_SCHEMA_VERSION,
  SLIDER_STEP,
  clampVolume,
  defaultSettingsFromConfig,
  deserializeSettings,
  serializeSettings,
} from '../src/app/settingsModel';
import { input } from './helpers';

const DT = 1 / 60;

function campaignConfig() {
  const config = createDefaultConfig();
  config.station = { ...config.station, x: 1060, y: 600, radius: 55, dockRadius: 120 };
  config.ship.spawn = { x: 950, y: 600 };
  config.asteroids.slots = [
    { id: 0, x: 790, y: 636, radius: 22 },
    { id: 1, x: 790, y: 564, radius: 22 },
    { id: 2, x: 765, y: 600, radius: 16 },
  ];
  config.missions.missions = [
    {
      id: 'mission-1',
      chapter: 1,
      order: 1,
      title: 'First haul',
      objective: { verb: 'mine', targetId: 'ore', amount: 10 },
      rewards: { xp: 50, credits: 100 },
      transmission: { speaker: 'Nine', text: 'Welcome back to Belt Station 9.' },
    },
  ];
  return config;
}

function mineUntil(sim: Simulation, predicate: () => boolean, maxTicks = 900): void {
  const mining = input({
    aimDirection: { x: -1, y: 0 },
    aimPoint: { x: 790, y: 600 },
    mine: true,
  });
  for (let i = 0; i < maxTicks; i += 1) {
    if (predicate()) return;
    sim.tick(mining, DT);
  }
}

describe('versioned run state save round-trip', () => {
  it('serializes and restores the full run state into a new simulation', () => {
    const config = campaignConfig();
    const sim = new Simulation(config);
    mineUntil(sim, () => sim.getSnapshot().cargo.used >= 10);
    expect(sim.getSnapshot().cargo.used).toBe(10);
    sim.tick(input({ interactPressed: true }), DT);
    expect(sim.getSnapshot().docked).toBe(true);
    expect(sim.sellAll()).toEqual({ ok: true, units: 10, creditsEarned: 50 });
    expect(sim.buyUpgrade('improved-mining-laser')).toEqual({ ok: true });
    sim.notifyMissionCompleted('mission-1');

    const state = sim.getRunState();
    state.progression = {
      xp: 120,
      level: 2,
      skillPoints: 1,
      skillRanks: { 'expanded-hold': 1 },
    };
    state.hull = { current: 70, max: 100 };
    state.missions = { ...state.missions, currentMissionId: 'mission-1' };
    state.cargo = { ...state.cargo, alloy: 2 };

    const raw = serializeRunState(state, '2026-12-28T12:00:00.000Z');
    const envelope = JSON.parse(raw) as Record<string, unknown>;
    expect(envelope.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
    expect(envelope.savedAt).toBe('2026-12-28T12:00:00.000Z');

    const result = deserializeRunState(raw);
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.message);
    expect(result.savedAt).toBe('2026-12-28T12:00:00.000Z');
    expect(result.state).toEqual(state);

    const restored = new Simulation(config, result.state);
    expect(restored.getRunState()).toEqual(state);
    const snapshot = restored.getSnapshot();
    expect(snapshot.sectorId).toBe(state.sectorId);
    expect(snapshot.time).toBe(state.time);
    expect(snapshot.ship).toMatchObject({
      x: state.ship.x,
      y: state.ship.y,
      vx: state.ship.vx,
      vy: state.ship.vy,
      angle: state.ship.angle,
    });
    expect(snapshot.cargo.used).toBe(2);
    expect(snapshot.cargo.capacity).toBe(state.cargoCapacity);
    expect(snapshot.cargo.units).toEqual(state.cargo);
    expect(snapshot.credits).toBe(state.credits);
    expect(snapshot.ownedUpgrades).toEqual(state.ownedUpgrades);
    expect(snapshot.miningRate).toBe(state.miningRate);
    for (const savedAsteroid of state.asteroids) {
      const restoredAsteroid = snapshot.asteroids.find(
        (asteroid) => asteroid.id === savedAsteroid.id,
      );
      expect(restoredAsteroid).toMatchObject({
        active: savedAsteroid.active,
        integrity: savedAsteroid.integrity,
        respawnTimer: savedAsteroid.respawnTimer,
        flashTimer: savedAsteroid.flashTimer,
      });
    }
    expect(snapshot.progression).toEqual({
      xp: 120,
      level: 2,
      skillPoints: 1,
      nextLevelXp: 250,
    });
    expect(snapshot.hull).toEqual({ current: 70, max: 100 });
    expect(snapshot.objective).toBe('First haul');
    expect(snapshot.save).toEqual({ revision: 0, lastTrigger: null });
  });

  it('fills fresh defaults for config asteroid slots missing from the saved state', () => {
    const config = campaignConfig();
    const state = new Simulation(config).getRunState();
    state.asteroids = state.asteroids.filter((asteroid) => asteroid.id !== 2);
    const restored = new Simulation(config, state);
    const snapshot = restored.getSnapshot();
    expect(snapshot.asteroids).toHaveLength(3);
    const missing = snapshot.asteroids.find((asteroid) => asteroid.id === 2);
    expect(missing).toMatchObject({
      active: true,
      integrity: config.asteroids.orePerAsteroid,
      respawnTimer: 0,
      flashTimer: 0,
    });
  });

  it('rejects schema mismatches, invalid JSON and invalid state shapes', () => {
    const config = campaignConfig();
    const state = new Simulation(config).getRunState();

    const mismatch = deserializeRunState(
      JSON.stringify({ schemaVersion: 2, savedAt: '2026-01-01T00:00:00.000Z', state }),
    );
    expect(mismatch.ok).toBe(false);
    if (!mismatch.ok) {
      expect(mismatch.reason).toBe('schema-mismatch');
      expect(mismatch.foundVersion).toBe(2);
      expect(mismatch.message).toMatch(/discard/i);
    }

    const missingVersion = deserializeRunState(
      JSON.stringify({ savedAt: '2026-01-01T00:00:00.000Z', state }),
    );
    expect(missingVersion.ok).toBe(false);
    if (!missingVersion.ok) {
      expect(missingVersion.reason).toBe('schema-mismatch');
      expect(missingVersion.message).toMatch(/discard/i);
    }

    const badJson = deserializeRunState('{not valid json');
    expect(badJson.ok).toBe(false);
    if (!badJson.ok) {
      expect(badJson.reason).toBe('invalid-json');
      expect(badJson.message.length).toBeGreaterThan(0);
    }

    for (const raw of ['42', '[]', 'null', '"save"']) {
      const nonObject = deserializeRunState(raw);
      expect(nonObject.ok).toBe(false);
      if (!nonObject.ok) {
        expect(nonObject.reason).toBe('invalid-state');
        expect(nonObject.message).toMatch(/discard/i);
      }
    }

    const badField = deserializeRunState(
      JSON.stringify({
        schemaVersion: SAVE_SCHEMA_VERSION,
        savedAt: '2026-01-01T00:00:00.000Z',
        state: { ...state, credits: 'lots' },
      }),
    );
    expect(badField.ok).toBe(false);
    if (!badField.ok) expect(badField.reason).toBe('invalid-state');

    const missingHull = deserializeRunState(
      JSON.stringify({
        schemaVersion: SAVE_SCHEMA_VERSION,
        savedAt: '2026-01-01T00:00:00.000Z',
        state: { ...state, hull: undefined },
      }),
    );
    expect(missingHull.ok).toBe(false);
    if (!missingHull.ok) expect(missingHull.reason).toBe('invalid-state');

    const nonFiniteRaw = serializeRunState(state, '2026-01-01T00:00:00.000Z').replace(
      /"credits":-?\d+(\.\d+)?/,
      '"credits":1e999',
    );
    const nonFinite = deserializeRunState(nonFiniteRaw);
    expect(nonFinite.ok).toBe(false);
    if (!nonFinite.ok) expect(nonFinite.reason).toBe('invalid-state');
  });
});

describe('auto-save revision triggers', () => {
  it('writes only when the snapshot revision is newer than the last written revision', () => {
    expect(autoSaveShouldWrite(0, { revision: 0, lastTrigger: null })).toBe(false);
    expect(autoSaveShouldWrite(0, { revision: 1, lastTrigger: 'dock' })).toBe(true);
    expect(autoSaveShouldWrite(1, { revision: 1, lastTrigger: 'dock' })).toBe(false);
    expect(autoSaveShouldWrite(1, { revision: 2, lastTrigger: 'undock' })).toBe(true);
  });

  it('bumps revision on dock, undock and mission completion only', () => {
    const config = createDefaultConfig();
    config.station = { ...config.station, x: 1000, y: 600, radius: 55, dockRadius: 120 };
    config.ship.spawn = { x: 900, y: 600 };
    config.asteroids.slots = [{ id: 0, x: 1500, y: 300, radius: 40 }];
    const sim = new Simulation(config);

    expect(sim.getSnapshot().save).toEqual({ revision: 0, lastTrigger: null });
    for (let i = 0; i < 60; i += 1) sim.tick(input(), DT);
    expect(sim.getSnapshot().save).toEqual({ revision: 0, lastTrigger: null });

    sim.tick(input({ interactPressed: true }), DT);
    expect(sim.getSnapshot().docked).toBe(true);
    expect(sim.getSnapshot().save).toEqual({ revision: 1, lastTrigger: 'dock' });

    sim.undock();
    expect(sim.getSnapshot().docked).toBe(false);
    expect(sim.getSnapshot().save).toEqual({ revision: 2, lastTrigger: 'undock' });

    sim.undock();
    expect(sim.getSnapshot().save).toEqual({ revision: 2, lastTrigger: 'undock' });

    sim.tick(input({ interactPressed: true }), DT);
    expect(sim.getSnapshot().save).toEqual({ revision: 3, lastTrigger: 'dock' });

    sim.tick(input({ cancelPressed: true }), DT);
    expect(sim.getSnapshot().docked).toBe(false);
    expect(sim.getSnapshot().save).toEqual({ revision: 4, lastTrigger: 'undock' });

    sim.tick(input({ interactPressed: true }), DT);
    expect(sim.getSnapshot().save).toEqual({ revision: 5, lastTrigger: 'dock' });
    sim.tick(input({ interactPressed: true }), DT);
    expect(sim.getSnapshot().docked).toBe(false);
    expect(sim.getSnapshot().save).toEqual({ revision: 6, lastTrigger: 'undock' });

    sim.notifyMissionCompleted('mission-a');
    expect(sim.getSnapshot().save).toEqual({
      revision: 7,
      lastTrigger: 'mission-complete',
    });
    sim.notifyMissionCompleted('mission-a');
    expect(sim.getSnapshot().save).toEqual({
      revision: 7,
      lastTrigger: 'mission-complete',
    });
    sim.notifyMissionCompleted('mission-b');
    expect(sim.getSnapshot().save).toEqual({
      revision: 8,
      lastTrigger: 'mission-complete',
    });

    for (let i = 0; i < 120; i += 1) sim.tick(input(), DT);
    expect(sim.getSnapshot().save).toEqual({
      revision: 8,
      lastTrigger: 'mission-complete',
    });
  });

  it('sells crafted goods in cargo at their configured prices while docked', () => {
    const config = campaignConfig();
    const state = new Simulation(config).getRunState();
    state.cargo = { alloy: 2, 'refined-ingot': 1 };
    const sim = new Simulation(config, state);
    sim.tick(input({ interactPressed: true }), DT);
    expect(sim.getSnapshot().docked).toBe(true);
    expect(sim.sellAll()).toEqual({ ok: true, units: 3, creditsEarned: 148 });
    const snapshot = sim.getSnapshot();
    expect(snapshot.credits).toBe(148);
    expect(snapshot.cargo.used).toBe(0);
  });
});

describe('SaveStore and settings adapter', () => {
  it('reports empty, writes, loads and clears a save in storage', () => {
    const storage = createMemoryStorage();
    const store = new SaveStore(storage);
    expect(store.loadSave()).toEqual({ status: 'empty' });
    expect(store.hasSave()).toBe(false);

    const config = campaignConfig();
    const state = new Simulation(config).getRunState();
    expect(store.writeSave(state, '2026-12-28T12:00:00.000Z')).toBe(true);
    expect(store.hasSave()).toBe(true);
    expect(storage.getItem(SAVE_STORAGE_KEY)).not.toBeNull();

    const loaded = store.loadSave();
    expect(loaded.status).toBe('loaded');
    if (loaded.status === 'loaded') {
      expect(loaded.state).toEqual(state);
      expect(loaded.savedAt).toBe('2026-12-28T12:00:00.000Z');
    }

    store.clearSave();
    expect(store.hasSave()).toBe(false);
    expect(store.loadSave()).toEqual({ status: 'empty' });
  });

  it('falls back to in-memory storage when browser storage is unavailable', () => {
    const store = new SaveStore(createBrowserStorage());
    const state = new Simulation(campaignConfig()).getRunState();
    expect(store.writeSave(state, '2026-12-28T12:00:00.000Z')).toBe(true);
    expect(store.hasSave()).toBe(true);
    const loaded = store.loadSave();
    expect(loaded.status).toBe('loaded');
    if (loaded.status === 'loaded') {
      expect(loaded.state).toEqual(state);
    }
    store.clearSave();
    expect(store.hasSave()).toBe(false);
    expect(store.loadSave()).toEqual({ status: 'empty' });
  });

  it('discards incompatible and corrupt saves with a message and removes the key', () => {
    const storage = createMemoryStorage();
    const store = new SaveStore(storage);
    const state = new Simulation(campaignConfig()).getRunState();

    storage.setItem(
      SAVE_STORAGE_KEY,
      JSON.stringify({ schemaVersion: 99, savedAt: '2026-01-01T00:00:00.000Z', state }),
    );
    const mismatch = store.loadSave();
    expect(mismatch.status).toBe('discarded');
    if (mismatch.status === 'discarded') {
      expect(mismatch.message).toMatch(/discard/i);
      expect(mismatch.message).toMatch(/99/);
    }
    expect(storage.getItem(SAVE_STORAGE_KEY)).toBeNull();
    expect(store.hasSave()).toBe(false);

    storage.setItem(SAVE_STORAGE_KEY, '{"schemaVersion":');
    const corrupt = store.loadSave();
    expect(corrupt.status).toBe('discarded');
    if (corrupt.status === 'discarded') {
      expect(corrupt.message.length).toBeGreaterThan(0);
    }
    expect(storage.getItem(SAVE_STORAGE_KEY)).toBeNull();
  });

  it('stores and loads settings with corrupt or mismatched data falling back to defaults', () => {
    const storage = createMemoryStorage();
    const store = new SaveStore(storage);
    const defaults = { music: 0.6, sfx: 0.8 };
    expect(store.loadSettings(defaults)).toEqual(defaults);

    expect(store.writeSettings({ music: 0.3, sfx: 0.9 })).toBe(true);
    expect(storage.getItem(SETTINGS_STORAGE_KEY)).not.toBeNull();
    expect(store.loadSettings(defaults)).toEqual({ music: 0.3, sfx: 0.9 });

    storage.setItem(SETTINGS_STORAGE_KEY, '{bad');
    expect(store.loadSettings(defaults)).toEqual(defaults);

    storage.setItem(
      SETTINGS_STORAGE_KEY,
      JSON.stringify({ schemaVersion: 42, settings: { music: 0, sfx: 0 } }),
    );
    expect(store.loadSettings(defaults)).toEqual(defaults);
  });

  it('swallows storage failures from write and read operations', () => {
    const failing: StorageLike = {
      getItem() {
        throw new Error('denied');
      },
      setItem() {
        throw new Error('quota');
      },
      removeItem() {
        throw new Error('denied');
      },
    };
    const store = new SaveStore(failing);
    const state = new Simulation(campaignConfig()).getRunState();
    expect(store.writeSave(state)).toBe(false);
    expect(store.writeSettings({ music: 0.5, sfx: 0.5 })).toBe(false);
    expect(store.hasSave()).toBe(false);
    expect(store.loadSettings({ music: 0.6, sfx: 0.8 })).toEqual({
      music: 0.6,
      sfx: 0.8,
    });
    expect(store.loadSave().status).toBe('discarded');
    expect(() => store.clearSave()).not.toThrow();
  });

  it('clamps, serializes and tolerantly deserializes volume settings', () => {
    expect(SLIDER_STEP).toBe(0.1);
    expect(clampVolume(-1)).toBe(0);
    expect(clampVolume(2)).toBe(1);
    expect(clampVolume(0.5)).toBe(0.5);
    expect(clampVolume(Number.NaN)).toBe(0);
    expect(clampVolume(Number.POSITIVE_INFINITY)).toBe(1);
    expect(clampVolume(Number.NEGATIVE_INFINITY)).toBe(0);

    const config = createDefaultConfig();
    expect(defaultSettingsFromConfig(config)).toEqual({ music: 0.6, sfx: 0.8 });

    const raw = serializeSettings({ music: 0.7, sfx: 0.2 });
    expect(JSON.parse(raw)).toEqual({
      schemaVersion: SETTINGS_SCHEMA_VERSION,
      settings: { music: 0.7, sfx: 0.2 },
    });

    const defaults = { music: 0.5, sfx: 0.5 };
    expect(deserializeSettings(raw, defaults)).toEqual({ music: 0.7, sfx: 0.2 });
    expect(deserializeSettings(null, defaults)).toEqual(defaults);
    expect(deserializeSettings('nope', defaults)).toEqual(defaults);
    expect(
      deserializeSettings(
        JSON.stringify({ schemaVersion: 2, settings: { music: 0.1, sfx: 0.1 } }),
        defaults,
      ),
    ).toEqual(defaults);
    expect(
      deserializeSettings(
        JSON.stringify({
          schemaVersion: SETTINGS_SCHEMA_VERSION,
          settings: { music: 4, sfx: -2 },
        }),
        defaults,
      ),
    ).toEqual({ music: 1, sfx: 0 });
    expect(
      deserializeSettings(
        JSON.stringify({ schemaVersion: SETTINGS_SCHEMA_VERSION, settings: { music: 0.5 } }),
        defaults,
      ),
    ).toEqual(defaults);
  });
});
