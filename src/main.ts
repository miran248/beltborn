import './style.css';
import { defaultConfig } from './config';
import { Simulation } from './simulation/simulation';
import { GameRenderer } from './render/gameRenderer';
import { Hud } from './ui/hud';
import { StoryUi } from './ui/storyUi';
import { InputController } from './input/inputController';
import { AudioEngine } from './audio/audioEngine';
import { mountAudioSettingsView } from './ui/audioSettings';
import { musicTrackForChapter } from './audio/audioRules';
import { derivePresentationFrame } from './presentation/cues';
import type { SimSnapshot } from './simulation/simulation';

const canvas = document.getElementById('game');
if (!(canvas instanceof HTMLCanvasElement)) {
  throw new Error('beltborn: #game canvas is missing');
}

const config = defaultConfig;
const sim = new Simulation(config);
const renderer = new GameRenderer(canvas, config);
const audio = new AudioEngine(config);
const hud = new Hud(config, {
  onSellAll: () => {
    audio.playSfx('ui-click');
    sim.sellAll();
  },
  onBuyUpgrade: (id) => {
    audio.playSfx('ui-click');
    sim.buyUpgrade(id);
  },
  onUndock: () => {
    sim.undock();
  },
});
mountAudioSettingsView(document.getElementById('hud') ?? document.body, audio);
sim.startStory();
const storyUi = new StoryUi({
  onAdvanceDialogue: () => {
    sim.advanceStoryDialogue();
  },
  onAcceptSideOrder: (id) => {
    sim.acceptSideOrder(id);
  },
  onAcceptGeneratedOrder: (id) => {
    sim.acceptGeneratedOrder(id);
  },
});
const input = new InputController(config, canvas);
const screenToWorld = (clientX: number, clientY: number) =>
  renderer.screenToWorld(clientX, clientY);

const frameOptions = {
  minThrustSpeed: config.ship.maxSpeed * config.presentation.audio.thrustMinSpeedRatio,
  fullThrustSpeed: config.ship.maxSpeed * config.presentation.audio.thrustFullSpeedRatio,
};

let lastTime = performance.now();
let accumulator = 0;
let previousSnapshot: SimSnapshot | null = null;
let nextGamepadUnlockAttempt = 0;

function frame(now: number): void {
  const elapsed = Math.min(Math.max(0, (now - lastTime) / 1000), 0.25);
  lastTime = now;

  const sampled = input.sample(sim.getSnapshot().ship, screenToWorld);
  if (!audio.unlocked && sampled.activeDevice === 'gamepad' && now >= nextGamepadUnlockAttempt) {
    nextGamepadUnlockAttempt = now + 1000;
    void audio.unlock();
  }
  accumulator += elapsed;

  let stepped = false;
  while (accumulator >= config.fixedTimestep) {
    const tickInput = stepped
      ? { ...sampled, interactPressed: false, cancelPressed: false }
      : sampled;
    sim.tick(tickInput, config.fixedTimestep);
    accumulator -= config.fixedTimestep;
    if (!stepped) {
      input.actionsConsumed();
      stepped = true;
    }
  }

  const snapshot = sim.getSnapshot();
  const presentationFrame = derivePresentationFrame(previousSnapshot, snapshot, frameOptions);
  previousSnapshot = snapshot;

  renderer.render(snapshot, presentationFrame);
  audio.applyFrame(presentationFrame);
  audio.setMusic(musicTrackForChapter(snapshot.chapter));
  hud.update(snapshot);
  storyUi.update(snapshot);
  hud.updateStationLabel(
    renderer.projectToScreen(snapshot.station.x, snapshot.station.y),
  );

  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
