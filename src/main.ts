import './style.css';
import { defaultConfig } from './config';
import { Simulation } from './simulation/simulation';
import { GameRenderer } from './render/gameRenderer';
import { Hud } from './ui/hud';
import { StoryUi } from './ui/storyUi';
import { InputController } from './input/inputController';
import { ShellUi } from './ui/shellUi';
import { SaveStore, createBrowserStorage } from './app/saveStore';
import { defaultSettingsFromConfig } from './app/settingsModel';
import { routeFrameInput } from './app/frameRouter';
import {
  initialShellState,
  reduceShell,
  type ShellEffect,
  type ShellEvent,
  type ShellState,
} from './app/shellModel';
import { autoSaveShouldWrite } from './simulation/save';
import type { DeviceKind } from './simulation/types';
import { AudioEngine } from './audio/audioEngine';
import { musicTrackForChapter } from './audio/audioRules';
import { derivePresentationFrame, type PresentationFrame } from './presentation/cues';
import type { SimSnapshot } from './simulation/simulation';

const canvas = document.getElementById('game');
if (!(canvas instanceof HTMLCanvasElement)) {
  throw new Error('beltborn: #game canvas is missing');
}

const EMPTY_FRAME: PresentationFrame = {
  cues: [],
  loops: { miningBeam: false, thrust: 0 },
};

const config = defaultConfig;
const renderer = new GameRenderer(canvas, config);
const store = new SaveStore(createBrowserStorage(), config);
const defaultSettings = defaultSettingsFromConfig(config);
const loadedSettings = store.loadSettings(defaultSettings);
const audio = new AudioEngine(config, { initialVolumes: loadedSettings });

let sim: Simulation | null = null;
let lastWrittenRevision = 0;
let failedSaveRevision = -1;
let saveRetryAfterMs = 0;

const input = new InputController(config, canvas);

const hud = new Hud(config, {
  onSellAll: () => {
    audio.playSfx('ui-click');
    sim?.sellAll();
  },
  onUndock: () => {
    sim?.undock();
  },
  onBuySkillNode: (id) => {
    audio.playSfx('ui-click');
    sim?.buySkillNode(id);
  },
  onRespec: () => {
    audio.playSfx('ui-click');
    sim?.respecSkillTree();
  },
  onOpenSkillTree: () => {
    audio.playSfx('ui-click');
    input.actionsConsumed();
    input.consumeInteract();
    sim?.openSkillTree();
  },
  onCloseSkillTree: () => {
    audio.playSfx('ui-click');
    input.actionsConsumed();
    input.consumeInteract();
    sim?.closeSkillTree();
  },
  onRefine: (recipeId) => {
    audio.playSfx('ui-click');
    sim?.refine(recipeId);
  },
  onRepair: () => {
    audio.playSfx('ui-click');
    sim?.repairHull();
  },
});

// StoryUi appends the order board into the dock panel built by Hud, so it is
// constructed after Hud and before the first frame.
const storyUi = new StoryUi({
  onAdvanceDialogue: () => {
    audio.playSfx('ui-click');
    sim?.advanceStoryDialogue();
  },
  onAcceptSideOrder: (id) => {
    audio.playSfx('ui-click');
    sim?.acceptSideOrder(id);
  },
  onAcceptGeneratedOrder: (id) => {
    audio.playSfx('ui-click');
    sim?.acceptGeneratedOrder(id);
  },
});
storyUi.setVisible(false);

const bootSave = store.loadSave();

let shellState: ShellState = initialShellState(
  loadedSettings,
  bootSave.status === 'loaded',
);
if (bootSave.status === 'discarded') {
  shellState = { ...shellState, message: bootSave.message };
}

let lastDevice: DeviceKind = 'keyboard';
let previousSnapshot: SimSnapshot | null = null;
let nextGamepadUnlockAttempt = 0;

const shellUi = new ShellUi({
  onEvent: (event) => {
    handleShellEvent(event);
  },
});

function handleShellEvent(event: ShellEvent): void {
  const result = reduceShell(shellState, event);
  shellState = result.state;
  audio.setVolumes(shellState.settings);
  for (const effect of result.effects) {
    applyShellEffect(effect);
  }
  shellUi.update(shellState, lastDevice);
}

function applyShellEffect(effect: ShellEffect): void {
  switch (effect.type) {
    case 'new-game':
      // Starting a new game (including a confirmed overwrite) drops the old slot
      // so Continue cannot resurrect the previous run. The slot is written again
      // only on the next dock, undock or mission completion.
      store.clearSave();
      sim = new Simulation(config);
      sim.startStory();
      lastWrittenRevision = 0;
      previousSnapshot = null;
      input.actionsConsumed();
      shellState = {
        ...shellState,
        hasSave: false,
        message: null,
      };
      break;
    case 'continue-game': {
      const result = store.loadSave();
      if (result.status === 'loaded') {
        sim = new Simulation(config, result.state);
        lastWrittenRevision = 0;
        previousSnapshot = null;
        input.actionsConsumed();
      } else {
        sim = null;
        lastWrittenRevision = 0;
        previousSnapshot = null;
        shellState = {
          ...shellState,
          screen: 'title',
          focus: 0,
          hasSave: false,
          message:
            result.status === 'discarded'
              ? result.message
              : 'No saved game to continue.',
        };
      }
      break;
    }
    case 'save-settings':
      store.writeSettings(shellState.settings);
      audio.setVolumes(shellState.settings);
      break;
    case 'quit-to-title':
      sim = null;
      lastWrittenRevision = 0;
      previousSnapshot = null;
      input.actionsConsumed();
      break;
  }
}

const frameOptions = {
  minThrustSpeed: config.ship.maxSpeed * config.presentation.audio.thrustMinSpeedRatio,
  fullThrustSpeed: config.ship.maxSpeed * config.presentation.audio.thrustFullSpeedRatio,
};

const screenToWorld = (clientX: number, clientY: number) =>
  renderer.screenToWorld(clientX, clientY);
const dummyScreenToWorld = (_clientX: number, _clientY: number) => ({ x: 0, y: 0 });

let lastTime = performance.now();
let accumulator = 0;

function frame(now: number): void {
  const elapsed = Math.min(Math.max(0, (now - lastTime) / 1000), 0.25);
  lastTime = now;

  const preSnapshot = sim ? sim.getSnapshot() : null;
  const preDocked = preSnapshot ? preSnapshot.docked : false;
  const blockingDialogue = preSnapshot ? preSnapshot.story?.blockingDialogue === true : false;
  const pose = preSnapshot ? preSnapshot.ship : { x: 0, y: 0, angle: 0 };
  const sampled = input.sample(pose, sim ? screenToWorld : dummyScreenToWorld);
  lastDevice = sampled.activeDevice;
  if (!audio.unlocked && sampled.activeDevice === 'gamepad' && now >= nextGamepadUnlockAttempt) {
    nextGamepadUnlockAttempt = now + 1000;
    void audio.unlock();
  }
  const missionLogOpen = storyUi.isLogOpen();
  const skillTreeOpen = preSnapshot ? preSnapshot.progression.skillTreeOpen : false;
  const route = routeFrameInput(
    {
      screen: shellState.screen,
      docked: preDocked,
      blockingDialogue,
      missionLogOpen,
      skillTreeOpen,
    },
    {
      uiActions: input.takeUiActions(),
      interactPressed: sampled.interactPressed,
      cancelPressed: sampled.cancelPressed,
    },
  );

  if (route.logAction === 'toggle') {
    storyUi.setLogOpen(!missionLogOpen);
  } else if (route.logAction === 'close') {
    storyUi.setLogOpen(false);
  }
  if (route.skillTreeAction === 'toggle') {
    sim?.openSkillTree();
  } else if (route.skillTreeAction === 'close') {
    sim?.closeSkillTree();
  }
  if (skillTreeOpen && route.skillTreeActions.length > 0) {
    for (const action of route.skillTreeActions) {
      hud.handleSkillTreeAction(action);
    }
  }
  if (
    missionLogOpen ||
    route.logAction !== null ||
    skillTreeOpen ||
    route.skillTreeAction !== null
  ) {
    // The log or skill tree consumed or is swallowing this frame's edges: stop a
    // cancel or interact latch from leaking into pause/undock on the next frame.
    input.actionsConsumed();
    input.consumeInteract();
  }

  if (shellState.screen !== 'playing') {
    for (const event of route.shellEvents) {
      handleShellEvent(event);
    }
    input.actionsConsumed();
  } else if (preDocked && !blockingDialogue && !skillTreeOpen) {
    for (const action of route.dockActions) {
      hud.handleDockUiAction(action);
    }
    if (sampled.interactPressed) {
      // While docked the interact edge is a dock-menu confirm (keyboard E, gamepad A).
      // Consume it so it cannot leak to the simulation or latch for a later frame.
      input.consumeInteract();
    }
  } else if (route.shellEvents.length > 0) {
    for (const event of route.shellEvents) {
      handleShellEvent(event);
    }
    input.actionsConsumed();
  }

  const nowPlaying = shellState.screen === 'playing' && sim !== null;
  if (nowPlaying && sim) {
    accumulator += elapsed;
    let stepped = false;
    while (accumulator >= config.fixedTimestep) {
      const tickInput = stepped
        ? {
            ...sampled,
            interactPressed: false,
            cancelPressed: false,
            skillTreePressed: false,
          }
        : {
            ...sampled,
            interactPressed: route.simInteract,
            cancelPressed: route.simCancel,
          };
      sim.tick(tickInput, config.fixedTimestep);
      accumulator -= config.fixedTimestep;
      if (!stepped) {
        input.actionsConsumed();
        stepped = true;
      }
    }
  } else {
    accumulator = 0;
  }

  const snapshot = sim ? sim.getSnapshot() : null;
  if (sim && snapshot && shellState.screen === 'playing') {
    if (autoSaveShouldWrite(lastWrittenRevision, snapshot.save)) {
      const revision = snapshot.save.revision;
      const nowMs = performance.now();
      // Retry a failed write at most once a second unless a new trigger arrives.
      const canAttempt =
        revision !== failedSaveRevision || nowMs >= saveRetryAfterMs;
      if (canAttempt) {
        if (store.writeSave(sim.getRunState())) {
          lastWrittenRevision = revision;
          failedSaveRevision = -1;
          saveRetryAfterMs = 0;
          const hasSave = store.hasSave();
          if (shellState.hasSave !== hasSave) {
            handleShellEvent({ type: 'set-has-save', hasSave });
          }
        } else {
          failedSaveRevision = revision;
          saveRetryAfterMs = nowMs + 1000;
        }
      }
    }
  }

  const playing = shellState.screen === 'playing';
  if (snapshot) {
    if (playing) {
      const presentationFrame = derivePresentationFrame(previousSnapshot, snapshot, frameOptions);
      previousSnapshot = snapshot;
      renderer.render(snapshot, presentationFrame);
      audio.applyFrame(presentationFrame);
    } else {
      previousSnapshot = snapshot;
      renderer.render(snapshot, EMPTY_FRAME);
      audio.applyFrame(EMPTY_FRAME);
    }
    audio.setMusic(musicTrackForChapter(snapshot.chapter, snapshot.postGame));
    // StoryUi renders the order board into the dock panel before Hud composes
    // its dock focus order, so Accept buttons are reachable on the same frame.
    storyUi.setVisible(playing);
    if (playing) {
      storyUi.update(snapshot);
    }
    hud.setVisible(playing);
    hud.update(snapshot);
    hud.updateStationLabel(
      renderer.projectToScreen(snapshot.station.x, snapshot.station.y),
    );
  } else {
    previousSnapshot = null;
    audio.applyFrame(EMPTY_FRAME);
    audio.setMusic('title');
    hud.setVisible(false);
    storyUi.setVisible(false);
  }

  shellUi.update(shellState, lastDevice);
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
