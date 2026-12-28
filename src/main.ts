import './style.css';
import { defaultConfig } from './config';
import { Simulation } from './simulation/simulation';
import { GameRenderer } from './render/gameRenderer';
import { Hud } from './ui/hud';
import { InputController } from './input/inputController';
import { ShellUi } from './ui/shellUi';
import {
  SaveStore,
  createMemoryStorage,
  type StorageLike,
} from './app/saveStore';
import { defaultSettingsFromConfig } from './app/settingsModel';
import {
  initialShellState,
  reduceShell,
  type ShellEffect,
  type ShellEvent,
  type ShellState,
} from './app/shellModel';
import { autoSaveShouldWrite } from './simulation/save';
import type { DeviceKind } from './simulation/types';
import type { UiAction } from './simulation/uiInput';

const canvas = document.getElementById('game');
if (!(canvas instanceof HTMLCanvasElement)) {
  throw new Error('beltborn: #game canvas is missing');
}

function createStorage(): StorageLike {
  try {
    const storage = window.localStorage;
    const probeKey = 'beltborn.storage-probe';
    storage.setItem(probeKey, '1');
    storage.removeItem(probeKey);
    return storage;
  } catch {
    return createMemoryStorage();
  }
}

const config = defaultConfig;
const renderer = new GameRenderer(canvas, config);
const store = new SaveStore(createStorage());

let sim: Simulation | null = null;
let lastWrittenRevision = 0;

const hud = new Hud(config, {
  onSellAll: () => {
    sim?.sellAll();
  },
  onBuyUpgrade: (id) => {
    sim?.buyUpgrade(id);
  },
  onUndock: () => {
    sim?.undock();
  },
});

const input = new InputController(config, canvas);

const defaultSettings = defaultSettingsFromConfig(config);
const loadedSettings = store.loadSettings(defaultSettings);
const bootSave = store.loadSave();

let shellState: ShellState = initialShellState(
  loadedSettings,
  bootSave.status === 'loaded',
);
if (bootSave.status === 'discarded') {
  shellState = { ...shellState, message: bootSave.message };
}

let lastDevice: DeviceKind = 'keyboard';

const shellUi = new ShellUi({
  onEvent: (event) => {
    handleShellEvent(event);
  },
});

function handleShellEvent(event: ShellEvent): void {
  const result = reduceShell(shellState, event);
  shellState = result.state;
  for (const effect of result.effects) {
    applyShellEffect(effect);
  }
  shellUi.update(shellState, lastDevice);
}

function applyShellEffect(effect: ShellEffect): void {
  switch (effect.type) {
    case 'new-game':
      sim = new Simulation(config);
      lastWrittenRevision = 0;
      input.actionsConsumed();
      break;
    case 'continue-game': {
      const result = store.loadSave();
      if (result.status === 'loaded') {
        sim = new Simulation(config, result.state);
        lastWrittenRevision = 0;
        input.actionsConsumed();
      } else {
        sim = null;
        lastWrittenRevision = 0;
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
      break;
    case 'quit-to-title':
      sim = null;
      lastWrittenRevision = 0;
      input.actionsConsumed();
      break;
  }
}

function dispatchUiActionToShell(action: UiAction): void {
  switch (action) {
    case 'up':
      handleShellEvent({ type: 'navigate', direction: -1 });
      break;
    case 'down':
      handleShellEvent({ type: 'navigate', direction: 1 });
      break;
    case 'left':
      handleShellEvent({ type: 'adjust', direction: -1 });
      break;
    case 'right':
      handleShellEvent({ type: 'adjust', direction: 1 });
      break;
    case 'confirm':
      handleShellEvent({ type: 'confirm' });
      break;
    case 'back':
      handleShellEvent({ type: 'back' });
      break;
  }
}

const screenToWorld = (clientX: number, clientY: number) =>
  renderer.screenToWorld(clientX, clientY);
const dummyScreenToWorld = (_clientX: number, _clientY: number) => ({ x: 0, y: 0 });

let lastTime = performance.now();
let accumulator = 0;

function frame(now: number): void {
  const elapsed = Math.min(Math.max(0, (now - lastTime) / 1000), 0.25);
  lastTime = now;

  const pose = sim ? sim.getSnapshot().ship : { x: 0, y: 0, angle: 0 };
  const sampled = input.sample(pose, sim ? screenToWorld : dummyScreenToWorld);
  lastDevice = sampled.activeDevice;
  const uiActions = input.takeUiActions();

  let interactPressed = sampled.interactPressed;
  let cancelPressed = sampled.cancelPressed;

  const wasPlaying = shellState.screen === 'playing' && sim !== null;
  const preDocked = sim ? sim.getSnapshot().docked : false;

  if (wasPlaying) {
    if (preDocked) {
      let consumedInteract = false;
      for (const action of uiActions) {
        if (action === 'back') {
          // Keep the simulated cancel edge so the dock closes.
          continue;
        }
        if (action === 'up' || action === 'down' || action === 'confirm') {
          if (hud.handleDockUiAction(action)) {
            consumedInteract = true;
          }
        }
      }
      if (consumedInteract) {
        interactPressed = false;
        input.consumeInteract();
      }
    } else {
      for (const action of uiActions) {
        if (action === 'back') {
          handleShellEvent({ type: 'back' });
          interactPressed = false;
          cancelPressed = false;
          input.actionsConsumed();
        }
      }
    }
  } else {
    for (const action of uiActions) {
      dispatchUiActionToShell(action);
    }
    interactPressed = false;
    cancelPressed = false;
    input.actionsConsumed();
  }

  const nowPlaying = shellState.screen === 'playing' && sim !== null;
  if (nowPlaying && sim) {
    accumulator += elapsed;
    let stepped = false;
    while (accumulator >= config.fixedTimestep) {
      const tickInput = stepped
        ? { ...sampled, interactPressed: false, cancelPressed: false }
        : { ...sampled, interactPressed, cancelPressed };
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
      store.writeSave(sim.getRunState());
      lastWrittenRevision = snapshot.save.revision;
      const hasSave = store.hasSave();
      if (shellState.hasSave !== hasSave) {
        handleShellEvent({ type: 'set-has-save', hasSave });
      }
    }
  }

  if (snapshot) {
    renderer.render(snapshot);
    hud.setVisible(shellState.screen === 'playing');
    hud.update(snapshot);
    hud.updateStationLabel(
      renderer.projectToScreen(snapshot.station.x, snapshot.station.y),
    );
  } else {
    hud.setVisible(false);
  }

  shellUi.update(shellState, lastDevice);
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
