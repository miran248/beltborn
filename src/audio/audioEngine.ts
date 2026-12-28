import type { GameConfig } from '../simulation/types';
import type { PresentationFrame } from '../presentation/cues';
import {
  assetUrl,
  MUSIC_ASSETS,
  SFX_ASSETS,
  type LoopName,
  type MusicTrack,
  type SfxName,
  type SoundName,
} from '../presentation/assets';
import {
  createAudioGate,
  canStartAudio,
  mixGains,
  normalizeAudioSettings,
  parseStoredAudioSettings,
  serializeAudioSettings,
  sfxForCues,
  unlockAudioGate,
  type AudioGateState,
  type AudioSettings,
} from './audioRules';

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

export interface AudioEngineOptions {
  storage?: StorageLike | null;
  target?: Window | null;
}

interface LoopVoice {
  name: LoopName;
  gain: GainNode | null;
  source: AudioBufferSourceNode | null;
  desired: number;
  loading: boolean;
}

type AudioContextCtor = typeof AudioContext;

function resolveAudioContextCtor(): AudioContextCtor | null {
  if (typeof window === 'undefined') return null;
  const scope = window as unknown as {
    AudioContext?: AudioContextCtor;
    webkitAudioContext?: AudioContextCtor;
  };
  return scope.AudioContext ?? scope.webkitAudioContext ?? null;
}

/**
 * Browser audio engine: Web Audio for SFX and loops, decoded MP3/OGG buffers
 * for music. Nothing is created or played before the first user input
 * (browser autoplay rules). Volumes persist under a dedicated versioned
 * localStorage key, separate from the game save.
 */
export class AudioEngine {
  private readonly storage: StorageLike | null;
  private readonly target: Window | null;
  private gate: AudioGateState = createAudioGate();
  private settings: AudioSettings;
  private context: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private readonly buffers = new Map<string, AudioBuffer>();
  private readonly pendingBuffers = new Map<string, Promise<AudioBuffer | null>>();
  private readonly loops: Record<LoopName, LoopVoice>;
  private musicSource: { source: AudioBufferSourceNode; gain: GainNode; track: MusicTrack } | null = null;
  private musicStarting: MusicTrack | null = null;
  private desiredMusic: MusicTrack | null = null;
  private readonly cleanup: Array<() => void> = [];
  private inputListeners: Array<() => void> = [];

  constructor(
    private readonly config: GameConfig,
    options: AudioEngineOptions = {},
  ) {
    const audioConfig = config.presentation.audio;
    let storage: StorageLike | null = null;
    if (options.storage !== undefined) {
      storage = options.storage;
    } else {
      try {
        storage = typeof window !== 'undefined' ? window.localStorage : null;
      } catch {
        storage = null;
      }
    }
    this.storage = storage;
    this.target = options.target !== undefined ? options.target : typeof window !== 'undefined' ? window : null;

    const defaults: AudioSettings = {
      master: audioConfig.masterVolume,
      music: audioConfig.musicVolume,
      sfx: audioConfig.sfxVolume,
    };
    this.settings = this.loadSettings(defaults);

    this.loops = {
      'mining-beam-loop': { name: 'mining-beam-loop', gain: null, source: null, desired: 0, loading: false },
      'thrust-hum': { name: 'thrust-hum', gain: null, source: null, desired: 0, loading: false },
    };

    this.installFirstInputUnlock();
  }

  /** True once user input has unlocked the gate and the context is running. */
  get unlocked(): boolean {
    return canStartAudio(this.gate) && this.context !== null && this.context.state === 'running';
  }

  getSettings(): AudioSettings {
    return { ...this.settings };
  }

  setVolume(kind: keyof AudioSettings, value: number): AudioSettings {
    this.settings = normalizeAudioSettings({ ...this.settings, [kind]: value }, this.settings);
    this.persistSettings();
    this.applyGains();
    return this.getSettings();
  }

  /** Called from every user input; safe and idempotent once audio is running. */
  async unlock(): Promise<void> {
    if (!canStartAudio(this.gate)) {
      this.gate = unlockAudioGate(this.gate);
    }
    if (!this.context) {
      const Ctor = resolveAudioContextCtor();
      if (!Ctor) return;
      try {
        this.context = new Ctor();
      } catch (error) {
        console.warn('beltborn: audio context unavailable', error);
        return;
      }
      this.buildGraph(this.context);
      this.preloadSounds();
    }
    if (this.context.state === 'suspended') {
      try {
        await this.context.resume();
      } catch {
        // The browser may still refuse until a later gesture; retry on next call.
      }
    }
    if (this.context.state === 'running') {
      this.removeFirstInputListeners();
      this.ensureDesiredMusic();
    }
    this.applyLoopTargets();
  }

  setMusic(track: MusicTrack): void {
    if (this.desiredMusic === track) return;
    this.desiredMusic = track;
    this.ensureDesiredMusic();
  }

  playSfx(name: SfxName): void {
    if (!this.unlocked || !this.context || !this.sfxBus) return;
    const path = SFX_ASSETS[name];
    const buffer = this.buffers.get(path);
    if (!buffer) {
      void this.loadBuffer(path);
      return;
    }
    const source = this.context.createBufferSource();
    source.buffer = buffer;
    source.connect(this.sfxBus);
    source.start();
  }

  applyFrame(frame: PresentationFrame): void {
    const settings = this.unlocked;
    if (settings) {
      for (const name of sfxForCues(frame.cues)) {
        this.playSfx(name);
      }
    }
    this.setLoopDesired('mining-beam-loop', frame.loops.miningBeam ? this.config.presentation.audio.beamLoopGain : 0);
    this.setLoopDesired('thrust-hum', frame.loops.thrust * this.config.presentation.audio.thrustLoopGain);
  }

  dispose(): void {
    for (const remove of this.cleanup) remove();
    this.cleanup.length = 0;
    this.stopMusic(0);
    for (const voice of Object.values(this.loops)) {
      try {
        voice.source?.stop();
      } catch {
        // already stopped
      }
      voice.source = null;
      voice.gain = null;
    }
    if (this.context) {
      void this.context.close();
      this.context = null;
    }
  }

  private loadSettings(defaults: AudioSettings): AudioSettings {
    let raw: string | null = null;
    if (this.storage) {
      try {
        raw = this.storage.getItem(this.config.presentation.audio.storageKey);
      } catch {
        raw = null;
      }
    }
    return parseStoredAudioSettings(raw, defaults);
  }

  private persistSettings(): void {
    if (!this.storage) return;
    try {
      this.storage.setItem(
        this.config.presentation.audio.storageKey,
        serializeAudioSettings(this.settings),
      );
    } catch {
      // Storage can be unavailable (private mode); settings still apply for the session.
    }
  }

  private installFirstInputUnlock(): void {
    if (!this.target) return;
    const onFirstInput = (): void => {
      void this.unlock();
    };
    for (const type of ['pointerdown', 'keydown', 'mousedown', 'touchstart']) {
      this.target.addEventListener(type, onFirstInput, { capture: true, passive: true });
      const remove = (): void => {
        this.target?.removeEventListener(type, onFirstInput, { capture: true });
      };
      this.inputListeners.push(remove);
      this.cleanup.push(remove);
    }
  }

  private removeFirstInputListeners(): void {
    for (const remove of this.inputListeners) remove();
    this.inputListeners = [];
  }

  private buildGraph(context: AudioContext): void {
    this.masterGain = context.createGain();
    this.musicBus = context.createGain();
    this.sfxBus = context.createGain();
    this.musicBus.connect(this.masterGain);
    this.sfxBus.connect(this.masterGain);
    this.masterGain.connect(context.destination);
    this.applyGains();
  }

  private applyGains(): void {
    if (!this.context) return;
    const gains = mixGains(this.settings);
    const now = this.context.currentTime;
    this.masterGain?.gain.setTargetAtTime(gains.master, now, 0.03);
    this.musicBus?.gain.setTargetAtTime(this.settings.music, now, 0.03);
    this.sfxBus?.gain.setTargetAtTime(this.settings.sfx, now, 0.03);
  }

  private preloadSounds(): void {
    const names = Object.keys(SFX_ASSETS) as SoundName[];
    for (const name of names) {
      void this.loadBuffer(SFX_ASSETS[name]);
    }
  }

  private loadBuffer(path: string): Promise<AudioBuffer | null> {
    const existing = this.buffers.get(path);
    if (existing) return Promise.resolve(existing);
    const inFlight = this.pendingBuffers.get(path);
    if (inFlight) return inFlight;
    const context = this.context;
    if (!context) return Promise.resolve(null);
    const promise = fetch(assetUrl(path))
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status} for ${path}`);
        return response.arrayBuffer();
      })
      .then((data) => context.decodeAudioData(data))
      .then((buffer) => {
        this.buffers.set(path, buffer);
        this.pendingBuffers.delete(path);
        this.ensureLoopVoiceReady(path);
        return buffer;
      })
      .catch((error: unknown) => {
        this.pendingBuffers.delete(path);
        console.warn(`beltborn: could not load audio ${path}`, error);
        return null;
      });
    this.pendingBuffers.set(path, promise);
    return promise;
  }

  private ensureLoopVoiceReady(path: string): void {
    for (const voice of Object.values(this.loops)) {
      if (SFX_ASSETS[voice.name] === path) {
        this.ensureLoopVoice(voice);
      }
    }
  }

  private ensureLoopVoice(voice: LoopVoice): void {
    const context = this.context;
    const sfxBus = this.sfxBus;
    if (!context || !sfxBus || voice.source) return;
    const path = SFX_ASSETS[voice.name];
    const buffer = this.buffers.get(path);
    if (!buffer) {
      if (!voice.loading) {
        voice.loading = true;
        void this.loadBuffer(path).then(() => {
          voice.loading = false;
        });
      }
      return;
    }
    const gain = context.createGain();
    gain.gain.value = 0;
    gain.connect(sfxBus);
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.connect(gain);
    source.start();
    voice.gain = gain;
    voice.source = source;
    voice.loading = false;
    this.applyLoopTarget(voice);
  }

  private setLoopDesired(name: LoopName, desired: number): void {
    const voice = this.loops[name];
    voice.desired = Math.max(0, desired);
    if (!this.unlocked || !this.context) return;
    this.ensureLoopVoice(voice);
    this.applyLoopTarget(voice);
  }

  private applyLoopTargets(): void {
    for (const voice of Object.values(this.loops)) {
      this.ensureLoopVoice(voice);
      this.applyLoopTarget(voice);
    }
  }

  private applyLoopTarget(voice: LoopVoice): void {
    if (!voice.gain || !this.context) return;
    const now = this.context.currentTime;
    const fade = Math.max(0.01, this.config.presentation.audio.loopFadeSeconds);
    voice.gain.gain.setTargetAtTime(voice.desired, now, fade);
  }

  private ensureDesiredMusic(): void {
    if (!this.context || !this.unlocked || !this.desiredMusic) return;
    if (this.musicStarting !== null) return;
    if (this.musicSource?.track === this.desiredMusic) return;
    void this.startMusic(this.desiredMusic);
  }

  private async startMusic(track: MusicTrack): Promise<void> {
    const context = this.context;
    const musicBus = this.musicBus;
    if (!context || !musicBus) return;
    if (this.musicSource?.track === track || this.musicStarting !== null) return;
    this.musicStarting = track;
    const buffer = await this.loadBuffer(MUSIC_ASSETS[track]);
    this.musicStarting = null;
    if (!buffer || this.desiredMusic !== track) {
      this.ensureDesiredMusic();
      return;
    }
    if (this.musicSource?.track === track) return;

    const fade = Math.max(0.05, this.config.presentation.audio.musicFadeSeconds);
    this.stopMusic(fade);

    const gain = context.createGain();
    gain.gain.value = 0;
    gain.connect(musicBus);
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.connect(gain);
    source.start();
    const now = context.currentTime;
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(1, now + fade);
    this.musicSource = { source, gain, track };
  }

  private stopMusic(fadeSeconds: number): void {
    const previous = this.musicSource;
    if (!previous || !this.context) return;
    const now = this.context.currentTime;
    previous.gain.gain.cancelScheduledValues(now);
    previous.gain.gain.setValueAtTime(previous.gain.gain.value, now);
    previous.gain.gain.linearRampToValueAtTime(0, now + Math.max(0.01, fadeSeconds));
    const source = previous.source;
    window.setTimeout(
      () => {
        try {
          source.stop();
        } catch {
          // already stopped
        }
      },
      Math.max(0.01, fadeSeconds) * 1000 + 120,
    );
    this.musicSource = null;
  }
}
