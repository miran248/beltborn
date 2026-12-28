import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDefaultConfig } from '../src/config';
import { AudioEngine } from '../src/audio/audioEngine';
import type { PresentationFrame } from '../src/presentation/cues';

/**
 * Headless guardrail for the browser audio engine using a minimal fake Web
 * Audio graph and storage. Proves the autoplay gate, the "unlock and repeated
 * input never restart the playing track" rule and the separate versioned
 * volume persistence.
 */

class FakeParam {
  value = 0;
  targets: Array<{ value: number; time: number }> = [];
  setValueAtTime(value: number): void {
    this.value = value;
  }
  linearRampToValueAtTime(value: number, _time: number): void {
    this.value = value;
  }
  setTargetAtTime(value: number, time: number): void {
    this.value = value;
    this.targets.push({ value, time });
  }
  cancelScheduledValues(): void {}
}

class FakeGain {
  gain = new FakeParam();
  connected = false;
  connect(): void {
    this.connected = true;
  }
}

interface FakeSource {
  buffer: FakeBuffer | null;
  loop: boolean;
  started: boolean;
  stopped: boolean;
  connect(): void;
  start(): void;
  stop(): void;
}

interface FakeBuffer {
  kind: 'music' | 'sfx';
  url: string;
  duration: number;
}

class FakeAudioContext {
  static instances: FakeAudioContext[] = [];
  static sources: FakeSource[] = [];
  static gains: FakeGain[] = [];

  state: 'suspended' | 'running' = 'suspended';
  currentTime = 0;
  destination = {};
  sampleRate = 44100;
  resumeCalls = 0;

  constructor() {
    FakeAudioContext.instances.push(this);
  }

  createGain(): FakeGain {
    const gain = new FakeGain();
    FakeAudioContext.gains.push(gain);
    return gain;
  }

  createBufferSource(): FakeSource {
    const source: FakeSource = {
      buffer: null,
      loop: false,
      started: false,
      stopped: false,
      connect: () => undefined,
      start: () => {
        source.started = true;
      },
      stop: () => {
        source.stopped = true;
      },
    };
    FakeAudioContext.sources.push(source);
    return source;
  }

  async resume(): Promise<void> {
    this.resumeCalls += 1;
    this.state = 'running';
  }

  async close(): Promise<void> {
    this.state = 'suspended';
  }

  async decodeAudioData(data: ArrayBuffer & { url?: string }): Promise<FakeBuffer> {
    const url = data.url ?? '';
    return {
      kind: url.includes('/audio/music/') ? 'music' : 'sfx',
      url,
      duration: 1,
    };
  }
}

function fakeWindow(): Window {
  const listeners = new Map<string, Set<EventListener>>();
  return {
    AudioContext: FakeAudioContext,
    innerWidth: 1440,
    innerHeight: 900,
    addEventListener(type: string, listener: EventListener) {
      const set = listeners.get(type) ?? new Set<EventListener>();
      set.add(listener);
      listeners.set(type, set);
    },
    removeEventListener(type: string, listener: EventListener) {
      listeners.get(type)?.delete(listener);
    },
    setTimeout: (handler: () => void) => {
      handler();
      return 0;
    },
  } as unknown as Window;
}

async function settle(rounds = 12): Promise<void> {
  for (let index = 0; index < rounds; index += 1) {
    await Promise.resolve();
  }
}

function musicStarts(): FakeSource[] {
  return FakeAudioContext.sources.filter(
    (source) => source.started && source.buffer?.kind === 'music',
  );
}

function sfxStarts(): FakeSource[] {
  return FakeAudioContext.sources.filter(
    (source) => source.started && source.buffer?.kind === 'sfx' && !source.loop,
  );
}

function frame(overrides: Partial<PresentationFrame['loops']> = {}): PresentationFrame {
  return {
    cues: [],
    loops: { miningBeam: false, thrust: 0, ...overrides },
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  FakeAudioContext.instances = [];
  FakeAudioContext.sources = [];
  FakeAudioContext.gains = [];
});

describe('AudioEngine autoplay gate and music', () => {
  it('creates no audio context and plays no sound before the first user input', () => {
    vi.stubGlobal('window', fakeWindow());
    vi.stubGlobal('fetch', vi.fn());
    const engine = new AudioEngine(createDefaultConfig());
    engine.setMusic('chapter-1');
    engine.applyFrame(frame({ miningBeam: true }));
    engine.playSfx('dock');
    expect(FakeAudioContext.instances).toHaveLength(0);
    expect(FakeAudioContext.sources).toHaveLength(0);
    expect(engine.unlocked).toBe(false);
  });

  it('unlocks on the first input, starts the desired track once and never restarts it on repeat input', async () => {
    vi.stubGlobal('window', fakeWindow());
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string) => ({
        ok: true,
        status: 200,
        arrayBuffer: async () => {
          const buffer = new ArrayBuffer(8);
          (buffer as ArrayBuffer & { url?: string }).url = String(input);
          return buffer;
        },
      })),
    );

    const engine = new AudioEngine(createDefaultConfig());
    engine.setMusic('chapter-1');
    expect(engine.unlocked).toBe(false);

    await engine.unlock();
    await settle();
    expect(FakeAudioContext.instances).toHaveLength(1);
    expect(engine.unlocked).toBe(true);
    expect(musicStarts()).toHaveLength(1);
    expect(musicStarts()[0]?.buffer?.url).toContain('ambient-chapter-1.mp3');

    // Further inputs / unlocks / repeated setMusic calls must not restart the track.
    await engine.unlock();
    await engine.unlock();
    engine.setMusic('chapter-1');
    engine.setMusic('chapter-1');
    await settle();
    expect(musicStarts()).toHaveLength(1);
    expect(FakeAudioContext.instances).toHaveLength(1);

    // A real chapter change crossfades to the new loop once.
    engine.setMusic('chapter-2');
    await settle();
    expect(musicStarts()).toHaveLength(2);
    expect(musicStarts()[1]?.buffer?.url).toContain('ambient-chapter-2.mp3');
  });

  it('reports unlocked only once the context is actually running', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.stubGlobal('window', fakeWindow());
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 404 })));
    const engine = new AudioEngine(createDefaultConfig());
    await engine.unlock();
    const context = FakeAudioContext.instances[0]!;
    expect(engine.unlocked).toBe(true);
    context.state = 'suspended';
    expect(engine.unlocked).toBe(false);
  });

  it('maps frame cues to SFX and sets continuous loop gains from config', async () => {
    vi.stubGlobal('window', fakeWindow());
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string) => ({
        ok: true,
        status: 200,
        arrayBuffer: async () => {
          const buffer = new ArrayBuffer(8);
          (buffer as ArrayBuffer & { url?: string }).url = String(input);
          return buffer;
        },
      })),
    );
    const config = createDefaultConfig();
    const engine = new AudioEngine(config);
    await engine.unlock();
    await settle();
    engine.applyFrame({
      cues: [
        { kind: 'ore-collected', amount: 2, x: 0, y: 0 },
        { kind: 'gate-travel', sectorName: 'Inner Rim' },
      ],
      loops: { miningBeam: true, thrust: 0.5 },
    });
    await settle();
    const playedUrls = sfxStarts().map((source) => source.buffer?.url ?? '');
    expect(playedUrls.some((url) => url.includes('ore-collected.ogg'))).toBe(true);
    expect(playedUrls.some((url) => url.includes('gate-whoosh.ogg'))).toBe(true);

    const targetValues = FakeAudioContext.gains.flatMap((gain) =>
      gain.gain.targets.map((target) => target.value),
    );
    expect(targetValues).toContain(config.presentation.audio.beamLoopGain);
    expect(targetValues).toContain(config.presentation.audio.thrustLoopGain * 0.5);
  });
});

describe('AudioEngine volumes follow the app settings model', () => {
  it('seeds from initial volumes, clamps updates and applies bus gains', async () => {
    vi.stubGlobal('window', fakeWindow());
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string) => ({
        ok: true,
        status: 200,
        arrayBuffer: async () => {
          const buffer = new ArrayBuffer(8);
          (buffer as ArrayBuffer & { url?: string }).url = String(input);
          return buffer;
        },
      })),
    );
    const engine = new AudioEngine(createDefaultConfig(), {
      initialVolumes: { music: 0.4, sfx: 0.9 },
    });
    expect(engine.getVolumes()).toEqual({ music: 0.4, sfx: 0.9 });
    await engine.unlock();
    await settle();
    engine.setVolumes({ music: 2, sfx: -1 });
    expect(engine.getVolumes()).toEqual({ music: 1, sfx: 0 });
    const targetValues = FakeAudioContext.gains.flatMap((gain) =>
      gain.gain.targets.map((target) => target.value),
    );
    expect(targetValues).toContain(0.4);
    expect(targetValues).toContain(0.9);
    expect(targetValues).toContain(1);
    expect(targetValues).toContain(0);
  });

  it('defaults to the config audio volumes', () => {
    vi.stubGlobal('window', fakeWindow());
    const config = createDefaultConfig();
    const engine = new AudioEngine(config);
    expect(engine.getVolumes()).toEqual({
      music: config.audio.defaultMusicVolume,
      sfx: config.audio.defaultSfxVolume,
    });
  });
});
