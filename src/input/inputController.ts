import type { DeviceKind, GameConfig, Vec2 } from '../simulation/types';
import {
  applyDeadzone,
  noseReticlePoint,
  normalizeThrust,
  resolveActiveDevice,
  thrustToWorld,
  type DeviceThresholds,
  type InputActivity,
} from '../simulation/inputMode';
import type { TickInput } from '../simulation/simulation';
import {
  uiActionForGamepadButton,
  uiActionsForKey,
  type UiAction,
} from '../simulation/uiInput';

export type ScreenToWorld = (clientX: number, clientY: number) => Vec2;

export interface ShipPose {
  x: number;
  y: number;
  angle: number;
}

export class InputController {
  private readonly thresholds: DeviceThresholds;
  private readonly keys = new Set<string>();
  private mouseClientX: number;
  private mouseClientY: number;
  private hasMouse = false;
  private mouseDown = false;
  private mouseMoveAccumulator = 0;
  private pendingInteract = false;
  private pendingCancel = false;
  private pendingUiActions: UiAction[] = [];
  private activeDevice: DeviceKind = 'keyboard';
  private previousButtons: boolean[] = [];
  private readonly cleanup: Array<() => void> = [];

  constructor(
    private readonly config: GameConfig,
    canvas: HTMLCanvasElement,
  ) {
    this.thresholds = {
      gamepadDeadzone: config.input.gamepadDeadzone,
      mouseMoveThreshold: config.input.mouseMoveThreshold,
    };
    const rect = canvas.getBoundingClientRect();
    this.mouseClientX = rect.left + rect.width / 2;
    this.mouseClientY = rect.top + rect.height / 2;

    this.listen(window, 'keydown', this.handleKeyDown);
    this.listen(window, 'keyup', this.handleKeyUp);
    this.listen(window, 'mousedown', this.handleMouseDown);
    this.listen(window, 'mouseup', this.handleMouseUp);
    this.listen(window, 'mousemove', this.handleMouseMove);
    this.listen(window, 'blur', this.handleBlur);
    this.listen(canvas, 'contextmenu', this.handleContextMenu);
  }

  dispose(): void {
    for (const remove of this.cleanup) remove();
    this.cleanup.length = 0;
  }

  /** One-shot dock/cancel presses are consumed by the first sim step of a frame. */
  actionsConsumed(): void {
    this.pendingInteract = false;
    this.pendingCancel = false;
  }

  consumeInteract(): void {
    this.pendingInteract = false;
  }

  /** Returns and clears the one-shot UI navigation edges latched since the last call. */
  takeUiActions(): UiAction[] {
    const actions = this.pendingUiActions;
    this.pendingUiActions = [];
    return actions;
  }

  sample(ship: ShipPose, screenToWorld: ScreenToWorld): TickInput {
    const pad = this.readGamepad();
    if (pad) {
      this.processGamepad(pad);
    } else {
      this.previousButtons = [];
    }

    // Thrust is gathered in the ship's frame: x = strafe right, y = forward.
    let localThrust: Vec2 = { x: 0, y: 0 };
    let aimDirection: Vec2 | null = null;
    let mine = false;

    if (this.activeDevice === 'keyboard') {
      const x = (this.keys.has('KeyD') ? 1 : 0) - (this.keys.has('KeyA') ? 1 : 0);
      const y = (this.keys.has('KeyW') ? 1 : 0) - (this.keys.has('KeyS') ? 1 : 0);
      localThrust = normalizeThrust(x, y);
      const world = screenToWorld(this.mouseClientX, this.mouseClientY);
      const dx = world.x - ship.x;
      const dy = world.y - ship.y;
      const distance = Math.hypot(dx, dy);
      if (distance > 1e-6) {
        aimDirection = { x: dx / distance, y: dy / distance };
      }
      mine = this.mouseDown;
    } else if (pad) {
      const deadzone = this.thresholds.gamepadDeadzone;
      localThrust = applyDeadzone(pad.axes[0] ?? 0, -(pad.axes[1] ?? 0), deadzone);
      const right = applyDeadzone(pad.axes[2] ?? 0, -(pad.axes[3] ?? 0), deadzone);
      const rightLength = Math.hypot(right.x, right.y);
      if (rightLength > 1e-6) {
        aimDirection = { x: right.x / rightLength, y: right.y / rightLength };
      }
      const rightTrigger = pad.buttons[7];
      mine = rightTrigger ? rightTrigger.pressed || rightTrigger.value > 0.5 : false;
    }

    const facing = aimDirection
      ? Math.atan2(aimDirection.y, aimDirection.x)
      : ship.angle;
    const thrust = thrustToWorld(localThrust, facing);
    const aimPoint = noseReticlePoint(
      ship,
      facing,
      this.config.mining.aimReticleDistance,
    );

    return {
      thrust,
      aimDirection,
      aimPoint,
      mine,
      interactPressed: this.pendingInteract,
      cancelPressed: this.pendingCancel,
      // The skill tree toggle is routed through uiActions (`KeyK` / gamepad X)
      // and the pure frame router, never latched here as a direct simulation edge.
      skillTreePressed: false,
      activeDevice: this.activeDevice,
    };
  }

  private listen(
    target: EventTarget,
    type: string,
    handler: (event: Event) => void,
  ): void {
    target.addEventListener(type, handler);
    this.cleanup.push(() => target.removeEventListener(type, handler));
  }

  private readonly handleKeyDown = (event: Event): void => {
    const keyEvent = event as KeyboardEvent;
    this.keys.add(keyEvent.code);
    this.switchDevice({ kind: 'keyboardKey' });
    const uiActions = uiActionsForKey(keyEvent.code);
    if (uiActions.length > 0) {
      keyEvent.preventDefault();
    }
    if (!keyEvent.repeat) {
      if (keyEvent.code === 'KeyE') this.pendingInteract = true;
      if (keyEvent.code === 'Escape') this.pendingCancel = true;
      for (const action of uiActions) {
        this.pendingUiActions.push(action);
      }
    }
  };

  private readonly handleKeyUp = (event: Event): void => {
    const keyEvent = event as KeyboardEvent;
    this.keys.delete(keyEvent.code);
  };

  private readonly handleMouseDown = (event: Event): void => {
    const mouseEvent = event as MouseEvent;
    this.mouseClientX = mouseEvent.clientX;
    this.mouseClientY = mouseEvent.clientY;
    this.hasMouse = true;
    this.switchDevice({ kind: 'mouseButton' });
    if (mouseEvent.button === 0) {
      this.mouseDown = true;
    }
  };

  private readonly handleMouseUp = (event: Event): void => {
    const mouseEvent = event as MouseEvent;
    if (mouseEvent.button === 0) {
      this.mouseDown = false;
    }
  };

  private readonly handleMouseMove = (event: Event): void => {
    const mouseEvent = event as MouseEvent;
    const previousX = this.mouseClientX;
    const previousY = this.mouseClientY;
    const hadPrevious = this.hasMouse;
    this.mouseClientX = mouseEvent.clientX;
    this.mouseClientY = mouseEvent.clientY;
    this.hasMouse = true;

    let dx = mouseEvent.movementX;
    let dy = mouseEvent.movementY;
    if (dx === 0 && dy === 0 && hadPrevious) {
      dx = this.mouseClientX - previousX;
      dy = this.mouseClientY - previousY;
    }
    const distance = Math.hypot(dx, dy);
    if (distance <= 0) return;

    this.mouseMoveAccumulator += distance;
    const next = resolveActiveDevice(
      this.activeDevice,
      { kind: 'mouseMove', distance: this.mouseMoveAccumulator },
      this.thresholds,
    );
    if (next !== this.activeDevice) {
      this.activeDevice = next;
      this.mouseMoveAccumulator = 0;
    } else if (this.mouseMoveAccumulator > this.thresholds.mouseMoveThreshold) {
      this.mouseMoveAccumulator = 0;
    }
  };

  private readonly handleBlur = (): void => {
    this.keys.clear();
    this.mouseDown = false;
    this.previousButtons = [];
    this.pendingUiActions = [];
  };

  private readonly handleContextMenu = (event: Event): void => {
    event.preventDefault();
  };

  private switchDevice(activity: InputActivity): void {
    const next = resolveActiveDevice(this.activeDevice, activity, this.thresholds);
    if (next !== this.activeDevice) {
      this.activeDevice = next;
      this.mouseMoveAccumulator = 0;
    }
  }

  private processGamepad(pad: Gamepad): void {
    const pressed: boolean[] = [];
    for (let index = 0; index < pad.buttons.length; index += 1) {
      const button = pad.buttons[index];
      const isPressed = button ? button.pressed || button.value > 0.5 : false;
      pressed[index] = isPressed;
      if (isPressed) {
        this.switchDevice({ kind: 'gamepadButton' });
        const wasPressed = this.previousButtons[index] === true;
        if (!wasPressed) {
          if (index === 0) this.pendingInteract = true;
          if (index === 1 || index === 9) this.pendingCancel = true;
          const uiAction = uiActionForGamepadButton(index);
          if (uiAction) this.pendingUiActions.push(uiAction);
        }
      }
    }
    this.previousButtons = pressed;

    const axes = pad.axes;
    const leftMagnitude = Math.hypot(axes[0] ?? 0, axes[1] ?? 0);
    const rightMagnitude = Math.hypot(axes[2] ?? 0, axes[3] ?? 0);
    const magnitude = Math.max(leftMagnitude, rightMagnitude);
    if (magnitude > 0) {
      this.switchDevice({ kind: 'gamepadAxis', magnitude });
    }
  }

  private readGamepad(): Gamepad | null {
    if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
      return null;
    }
    const pads = navigator.getGamepads();
    for (const pad of pads) {
      if (pad && pad.connected) return pad;
    }
    return null;
  }

}
