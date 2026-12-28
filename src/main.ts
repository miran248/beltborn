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
const input = new InputController(config, canvas);
const hud = new Hud(config, {
  onSellAll: () => {
    sim.sellAll();
  },
  onUndock: () => {
    sim.undock();
  },
  onBuySkillNode: (id) => {
    sim.buySkillNode(id);
  },
  onRespec: () => {
    sim.respecSkillTree();
  },
  onOpenSkillTree: () => {
    input.clearGameplayEdges();
    sim.openSkillTree();
  },
  onCloseSkillTree: () => {
    input.clearGameplayEdges();
    sim.closeSkillTree();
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
const screenToWorld = (clientX: number, clientY: number) =>
  renderer.screenToWorld(clientX, clientY);

let lastTime = performance.now();
let accumulator = 0;

function frame(now: number): void {
  const elapsed = Math.min(Math.max(0, (now - lastTime) / 1000), 0.25);
  lastTime = now;

  const beforeSnapshot = sim.getSnapshot();
  input.setOverlayOpen(beforeSnapshot.progression.skillTreeOpen);
  input.setDocked(beforeSnapshot.docked);
  input.setBlockingDialogue(beforeSnapshot.story?.blockingDialogue === true);
  const sampled = input.sample(beforeSnapshot.ship, screenToWorld);
  const uiNav = input.consumeUiNav();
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
      ? {
          ...sampled,
          interactPressed: false,
          cancelPressed: false,
          skillTreePressed: false,
        }
      : sampled;
    sim.tick(tickInput, config.fixedTimestep);
    accumulator -= config.fixedTimestep;
    if (!stepped) {
      input.actionsConsumed();
      stepped = true;
    }
  }

  const snapshot = sim.getSnapshot();
  renderer.render(snapshot);
  hud.update(snapshot);
  hud.handleUiNav(uiNav);
  storyUi.update(snapshot);
  hud.updateStationLabel(
    renderer.projectToScreen(snapshot.station.x, snapshot.station.y),
  );

  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
