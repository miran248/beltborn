import type { SimSnapshot } from '../simulation/simulation';
import type {
  ActiveMissionSnapshot,
  GeneratedOrderSnapshot,
  MissionLogEntrySnapshot,
  SideOrderSnapshot,
  StoryMessageSnapshot,
  StorySnapshot,
} from '../simulation/story';

export interface StoryUiHandlers {
  onAdvanceDialogue: () => void;
  onAcceptSideOrder: (id: string) => void;
  onAcceptGeneratedOrder: (id: string) => void;
}

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = '',
  text = '',
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

export class StoryUi {
  private readonly root: HTMLDivElement;
  private readonly objectivePanel: HTMLDivElement;
  private readonly objectiveBody: HTMLDivElement;
  private readonly messagePanel: HTMLDivElement;
  private readonly portrait: HTMLImageElement;
  private readonly messageSpeaker: HTMLDivElement;
  private readonly messageText: HTMLDivElement;
  private readonly messageProgress: HTMLDivElement;
  private readonly messageProgressFill: HTMLDivElement;
  private readonly continueButton: HTMLButtonElement;
  private readonly logOverlay: HTMLDivElement;
  private readonly logBody: HTMLDivElement;
  private readonly orderBoard: HTMLDivElement | null;
  private logOpen = false;
  private visible = true;
  private orderBoardSignature: string | null = null;
  private previousGamepadButtons: boolean[] = [];
  private currentPortrait: string | null = null;
  private readonly cleanup: Array<() => void> = [];

  constructor(private readonly handlers: StoryUiHandlers) {
    this.root = element('div', 'story-root');

    this.objectivePanel = element('div', 'story-objective hidden');
    this.objectiveBody = element('div', 'story-objective-body');
    this.objectivePanel.append(this.objectiveBody);

    this.messagePanel = element('div', 'story-message hidden');
    this.portrait = element('img', 'story-portrait');
    this.portrait.alt = '';
    this.portrait.addEventListener('error', () => {
      this.portrait.classList.add('hidden');
      this.messagePanel.classList.add('text-only');
    });
    const messageBody = element('div', 'story-message-body');
    this.messageSpeaker = element('div', 'story-speaker');
    this.messageText = element('div', 'story-text');
    this.messageProgress = element('div', 'story-message-progress');
    this.messageProgressFill = element('div', 'story-message-progress-fill');
    this.messageProgress.append(this.messageProgressFill);
    this.continueButton = element('button', 'story-continue', 'Continue');
    this.continueButton.type = 'button';
    this.continueButton.addEventListener('click', () =>
      this.handlers.onAdvanceDialogue(),
    );
    messageBody.append(
      this.messageSpeaker,
      this.messageText,
      this.messageProgress,
      this.continueButton,
    );
    this.messagePanel.append(this.portrait, messageBody);

    this.logOverlay = element('div', 'story-log-overlay hidden');
    const logPanel = element('div', 'story-log-panel');
    const logHeader = element('div', 'story-log-header');
    const logTitle = element('h2', '', 'Mission log');
    const logClose = element('button', 'story-log-close', 'Close');
    logClose.type = 'button';
    logClose.addEventListener('click', () => this.setLogOpen(false));
    logHeader.append(logTitle, logClose);
    this.logBody = element('div', 'story-log-body');
    const logHint = element(
      'div',
      'story-log-hint',
      'M or Y toggles the mission log · Esc or B closes',
    );
    logPanel.append(logHeader, this.logBody, logHint);
    this.logOverlay.append(logPanel);
    this.logOverlay.addEventListener('click', (event) => {
      if (event.target === this.logOverlay) this.setLogOpen(false);
    });

    this.root.append(this.objectivePanel, this.messagePanel, this.logOverlay);
    const container = document.getElementById('hud') ?? document.body;
    container.append(this.root);

    this.orderBoard = this.buildOrderBoard();

    const keyListener = (event: KeyboardEvent): void => {
      if (event.repeat) return;
      if (event.code === 'KeyM') {
        event.preventDefault();
        this.setLogOpen(!this.logOpen);
      } else if (event.code === 'Escape' && this.logOpen) {
        event.preventDefault();
        this.setLogOpen(false);
      }
    };
    window.addEventListener('keydown', keyListener);
    this.cleanup.push(() => window.removeEventListener('keydown', keyListener));
  }

  dispose(): void {
    for (const remove of this.cleanup) remove();
    this.cleanup.length = 0;
    this.root.remove();
    this.orderBoard?.remove();
  }

  setVisible(visible: boolean): void {
    this.visible = visible;
    this.root.classList.toggle('hidden', !visible);
    if (!visible) {
      this.logOpen = false;
      this.logOverlay.classList.add('hidden');
      this.orderBoard?.classList.add('hidden');
    }
  }

  update(snapshot: SimSnapshot): void {
    if (!this.visible) return;
    const story = snapshot.story;
    this.pollGamepad();
    this.renderObjective(story);
    this.renderMessage(story);
    this.renderLog(story);
    this.renderOrderBoard(story, snapshot.docked);
  }

  private setLogOpen(open: boolean): void {
    this.logOpen = open;
    this.logOverlay.classList.toggle('hidden', !open);
  }

  private pollGamepad(): void {
    if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
      return;
    }
    let pad: Gamepad | null = null;
    for (const candidate of navigator.getGamepads()) {
      if (candidate && candidate.connected) {
        pad = candidate;
        break;
      }
    }
    if (!pad) {
      this.previousGamepadButtons = [];
      return;
    }
    const pressed: boolean[] = [];
    for (let index = 0; index < pad.buttons.length; index += 1) {
      const button = pad.buttons[index];
      const isPressed = button ? button.pressed || button.value > 0.5 : false;
      pressed[index] = isPressed;
      if (!isPressed) continue;
      const wasPressed = this.previousGamepadButtons[index] === true;
      if (wasPressed) continue;
      if (index === 3) this.setLogOpen(!this.logOpen);
      if (index === 1 && this.logOpen) this.setLogOpen(false);
    }
    this.previousGamepadButtons = pressed;
  }

  private renderObjective(story: StorySnapshot | null): void {
    this.objectiveBody.replaceChildren();
    if (!story) {
      this.objectivePanel.classList.add('hidden');
      return;
    }
    this.objectivePanel.classList.remove('hidden');

    if (story.activeMission && story.chapter) {
      const heading = element(
        'div',
        'story-chapter-line',
        `Chapter ${story.chapter.number} · ${story.chapter.title}`,
      );
      const title = element('div', 'story-mission-title', story.activeMission.title);
      this.objectiveBody.append(heading, title);
      this.appendObjectives(this.objectiveBody, story.activeMission);
      if (story.activeMission.rewards.credits > 0 || story.activeMission.rewards.xp > 0) {
        this.objectiveBody.append(
          element(
            'div',
            'story-reward-line',
            `Reward: ${story.activeMission.rewards.credits} cr · ${story.activeMission.rewards.xp} XP`,
          ),
        );
      }
    } else if (story.phase === 'epilogue') {
      this.objectiveBody.append(
        element('div', 'story-chapter-line', `Chapter ${story.chapter?.number ?? 3}`),
        element('div', 'story-mission-title', 'Epilogue'),
        element('div', 'story-objective-line', 'Advance the dialogue to finish the story.'),
      );
    } else if (story.postGame) {
      this.objectiveBody.append(
        element('div', 'story-chapter-line', 'Campaign complete'),
        element('div', 'story-mission-title', 'Post-game sandbox'),
        element(
          'div',
          'story-objective-line',
          'All gates open · order board offers generated contracts.',
        ),
      );
    }

    for (const order of story.sideOrders) {
      if (!order.accepted) continue;
      this.objectiveBody.append(
        element(
          'div',
          'story-side-line',
          `Side order: ${order.title} (${order.progress}/${order.amount})`,
        ),
      );
    }
    for (const order of story.generatedOrders) {
      if (!order.accepted) continue;
      this.objectiveBody.append(
        element(
          'div',
          'story-side-line',
          `Contract: ${order.description} (${order.progress}/${order.amount})`,
        ),
      );
    }
  }

  private appendObjectives(
    container: HTMLElement,
    mission: ActiveMissionSnapshot | MissionLogEntrySnapshot,
  ): void {
    for (const objective of mission.objectives) {
      const line = element(
        'div',
        `story-objective-line${objective.done ? ' done' : ''}`,
        `${objective.done ? '✓' : '▸'} ${objective.description} (${objective.progress}/${objective.amount})`,
      );
      container.append(line);
    }
  }

  private renderMessage(story: StorySnapshot | null): void {
    const message = story?.activeMessage ?? null;
    if (!message) {
      this.messagePanel.classList.add('hidden');
      return;
    }
    this.messagePanel.classList.remove('hidden');
    this.renderPortrait(message);
    this.messageSpeaker.textContent = message.speakerName;
    this.messageText.textContent = message.text;
    const isDialogue = message.kind === 'dialogue';
    this.messagePanel.classList.toggle('dialogue', isDialogue);
    this.continueButton.classList.toggle('hidden', !isDialogue);
    this.messageProgress.classList.toggle('hidden', isDialogue);
    if (!isDialogue && message.duration > 0) {
      const ratio = Math.max(0, Math.min(1, message.remaining / message.duration));
      this.messageProgressFill.style.width = `${Math.round(ratio * 100)}%`;
    }
  }

  private renderPortrait(message: StoryMessageSnapshot): void {
    const portrait = message.portrait;
    if (!portrait) {
      this.portrait.classList.add('hidden');
      this.messagePanel.classList.add('text-only');
      this.currentPortrait = null;
      return;
    }
    if (this.currentPortrait !== portrait) {
      this.currentPortrait = portrait;
      this.portrait.src = portrait;
      this.portrait.classList.remove('hidden');
      this.messagePanel.classList.remove('text-only');
    }
  }

  private renderLog(story: StorySnapshot | null): void {
    if (!this.logOpen) return;
    this.logBody.replaceChildren();
    if (!story) {
      this.logBody.append(element('div', 'story-empty', 'No story in progress.'));
      return;
    }
    for (const chapter of story.chapters) {
      const section = element('section', 'story-log-chapter');
      const heading = element(
        'h3',
        '',
        `Chapter ${chapter.number} · ${chapter.title}${chapter.completed ? ' ✓' : ''}`,
      );
      section.append(heading);
      for (const mission of story.missionLog.filter(
        (entry) => entry.chapterId === chapter.id,
      )) {
        const row = element('div', `story-log-mission ${mission.state}`);
        const marker =
          mission.state === 'completed' ? '✓' : mission.state === 'active' ? '▸' : '·';
        row.append(element('div', 'story-log-mission-title', `${marker} ${mission.title}`));
        if (mission.state !== 'locked') {
          const objectiveList = element('div', 'story-log-objectives');
          for (const objective of mission.objectives) {
            objectiveList.append(
              element(
                'div',
                `story-log-objective${objective.done ? ' done' : ''}`,
                `${objective.description} (${objective.progress}/${objective.amount})`,
              ),
            );
          }
          row.append(objectiveList);
        }
        section.append(row);
      }
      if (chapter.unlockedGateIds.length > 0 && chapter.completed) {
        section.append(
          element(
            'div',
            'story-log-gates',
            `Gates unlocked: ${chapter.unlockedGateIds.join(', ')}`,
          ),
        );
      }
      this.logBody.append(section);
    }

    const ordersSection = element('section', 'story-log-chapter');
    ordersSection.append(element('h3', '', 'Station order board'));
    for (const order of story.sideOrders) {
      ordersSection.append(this.sideOrderSummary(order));
    }
    if (story.postGame) {
      ordersSection.append(element('h3', '', 'Post-game contracts'));
      if (story.generatedOrders.length === 0) {
        ordersSection.append(element('div', 'story-empty', 'No contracts on the board.'));
      }
      for (const order of story.generatedOrders) {
        ordersSection.append(this.generatedOrderSummary(order));
      }
    }
    this.logBody.append(ordersSection);

    const gates = element(
      'div',
      'story-log-gates',
      story.allGatesUnlocked
        ? 'All gates open.'
        : `Open gates: ${story.unlockedGateIds.join(', ') || 'none'}`,
    );
    this.logBody.append(gates);
  }

  private sideOrderSummary(order: SideOrderSnapshot): HTMLElement {
    const row = element('div', 'story-log-order');
    const title = `${order.title}${order.completedCount > 0 ? ` ×${order.completedCount}` : ''}`;
    row.append(element('div', 'story-log-order-title', title));
    row.append(element('div', 'story-log-order-desc', order.description));
    const status = !order.available
      ? 'Locked until a later chapter'
      : order.accepted
        ? `Accepted (${order.progress}/${order.amount})`
        : 'Available at the station order board';
    row.append(
      element(
        'div',
        'story-log-order-status',
        `${status} · ${order.rewards.credits} cr · ${order.rewards.xp} XP`,
      ),
    );
    return row;
  }

  private generatedOrderSummary(order: GeneratedOrderSnapshot): HTMLElement {
    const row = element('div', 'story-log-order');
    row.append(element('div', 'story-log-order-title', order.description));
    row.append(
      element(
        'div',
        'story-log-order-status',
        `${order.accepted ? `Accepted (${order.progress}/${order.amount})` : 'Available'} · ${order.rewards.credits} cr · ${order.rewards.xp} XP`,
      ),
    );
    return row;
  }

  private buildOrderBoard(): HTMLDivElement | null {
    const dockPanel = document.querySelector('.dock-panel');
    if (!dockPanel) return null;
    const board = element('div', 'order-board');
    board.append(element('h3', '', 'Order board'));
    const list = element('div', 'order-board-list');
    board.append(list);
    board.addEventListener('click', (event) => {
      const target = event.target;
      if (!(target instanceof HTMLElement)) return;
      const button = target.closest<HTMLButtonElement>('button[data-order-kind]');
      if (!button || button.disabled) return;
      const kind = button.dataset.orderKind;
      const id = button.dataset.orderId;
      if (!id) return;
      if (kind === 'side') this.handlers.onAcceptSideOrder(id);
      if (kind === 'generated') this.handlers.onAcceptGeneratedOrder(id);
    });
    if (dockPanel.lastElementChild) {
      dockPanel.insertBefore(board, dockPanel.lastElementChild);
    } else {
      dockPanel.append(board);
    }
    return board;
  }

  private renderOrderBoard(story: StorySnapshot | null, docked: boolean): void {
    if (!this.orderBoard) return;
    if (!story || !docked) {
      this.orderBoard.classList.add('hidden');
      if (!story) this.orderBoardSignature = null;
      return;
    }
    this.orderBoard.classList.remove('hidden');
    const list = this.orderBoard.querySelector('.order-board-list');
    if (!(list instanceof HTMLElement)) return;

    const signature = JSON.stringify({
      postGame: story.postGame,
      sideOrders: story.sideOrders.map((order) => [
        order.id,
        order.title,
        order.description,
        order.amount,
        order.progress,
        order.accepted,
        order.completedCount,
        order.available,
        order.rewards.credits,
        order.rewards.xp,
      ]),
      generatedOrders: story.generatedOrders.map((order) => [
        order.id,
        order.description,
        order.amount,
        order.progress,
        order.accepted,
        order.rewards.credits,
        order.rewards.xp,
      ]),
    });
    if (signature === this.orderBoardSignature) return;
    this.orderBoardSignature = signature;

    const active = document.activeElement;
    const focusedOrder =
      active instanceof HTMLButtonElement &&
      list.contains(active) &&
      active.dataset.orderKind !== undefined &&
      active.dataset.orderId !== undefined
        ? { kind: active.dataset.orderKind, id: active.dataset.orderId }
        : null;

    list.replaceChildren();

    for (const order of story.sideOrders) {
      const row = this.orderRow(
        order.title,
        order.description,
        order.rewards.credits,
        order.rewards.xp,
        order.accepted,
        order.progress,
        order.amount,
        order.available,
        'side',
        order.id,
        order.completedCount,
      );
      list.append(row);
    }

    if (story.postGame) {
      const heading = element('div', 'order-board-subtitle', 'Generated contracts');
      list.append(heading);
      for (const order of story.generatedOrders) {
        const row = this.orderRow(
          order.description,
          'Post-game contract, repeatable.',
          order.rewards.credits,
          order.rewards.xp,
          order.accepted,
          order.progress,
          order.amount,
          true,
          'generated',
          order.id,
          0,
        );
        list.append(row);
      }
    }

    if (focusedOrder) {
      const buttons = list.querySelectorAll<HTMLButtonElement>(
        'button[data-order-kind]',
      );
      for (const button of Array.from(buttons)) {
        if (
          button.dataset.orderKind === focusedOrder.kind &&
          button.dataset.orderId === focusedOrder.id &&
          !button.disabled
        ) {
          button.focus();
          break;
        }
      }
    }
  }

  private orderRow(
    title: string,
    description: string,
    credits: number,
    xp: number,
    accepted: boolean,
    progress: number,
    amount: number,
    available: boolean,
    kind: 'side' | 'generated',
    id: string,
    completedCount: number,
  ): HTMLElement {
    const row = element('div', 'order-row');
    const info = element('div', 'order-info');
    const titleText = `${title}${completedCount > 0 ? ` (done ×${completedCount})` : ''}`;
    info.append(element('div', 'order-title', titleText));
    info.append(element('div', 'order-desc', description));
    const statusText = accepted
      ? `In progress ${progress}/${amount}`
      : available
        ? `${credits} cr · ${xp} XP`
        : 'Unlocks in a later chapter';
    info.append(element('div', 'order-reward', statusText));
    const button = element('button', '', accepted ? 'Accepted' : 'Accept');
    button.type = 'button';
    button.disabled = accepted || !available;
    button.dataset.orderKind = kind;
    button.dataset.orderId = id;
    row.append(info, button);
    return row;
  }
}
