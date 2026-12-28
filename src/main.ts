import './style.css';
import { defaultConfig } from './config';
import { Simulation } from './simulation/simulation';
import { GameRenderer } from './render/gameRenderer';
import { Hud } from './ui/hud';
import { StoryUi } from './ui/storyUi';
import { InputController } from './input/inputController';

const canvas = document.getElementById('game');
if (!(canvas instanceof HTMLCanvasElement)) {
  throw new Error('beltborn: #game canvas is missing');
}

const config = defaultConfig;
const sim = new Simulation(config);
const renderer = new GameRenderer(canvas, config);
const hud = new Hud(config, {
  onSellAll: () => {
    sim.sellAll();
  },
  onBuyUpgrade: (id) => {
    sim.buyUpgrade(id);
  },
  onUndock: () => {
    sim.undock();
  },
  onRefine: (recipeId) => {
    sim.refine(recipeId);
  },
  onRepair: () => {
    sim.repairHull();
  },
});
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

let lastTime = performance.now();
let accumulator = 0;

function frame(now: number): void {
  const elapsed = Math.min(Math.max(0, (now - lastTime) / 1000), 0.25);
  lastTime = now;

  const sampled = input.sample(sim.getSnapshot().ship, screenToWorld);
  hud.handleMenuEdges({
    up: sampled.menuUp === true,
    down: sampled.menuDown === true,
    confirm: sampled.menuConfirm === true,
  });
  input.menuConsumed();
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
  input.setDocked(snapshot.docked);
  input.setBlockingDialogue(snapshot.story?.blockingDialogue === true);
  renderer.render(snapshot);
  hud.update(snapshot);
  storyUi.update(snapshot);
  hud.updateStationLabel(
    renderer.projectToScreen(snapshot.station.x, snapshot.station.y),
  );

  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
