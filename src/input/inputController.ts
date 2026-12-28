import type { DeviceKind, GameConfig, Vec2 } from '../simulation/types';
import {
  resolveActiveDevice,
  type DeviceThresholds,
  type InputActivity,
} from '../simulation/inputMode';
import type { TickInput } from '../simulation/simulation';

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
      localThrust = this.normalizeThrust(x, y);
      const world = screenToWorld(this.mouseClientX, this.mouseClientY);
      const dx = world.x - ship.x;
      const dy = world.y - ship.y;
      const distance = Math.hypot(dx, dy);
      if (distance > 1e-6) {
        aimDirection = { x: dx / distance, y: dy / distance };
      }
      mine = this.mouseDown;
    } else if (pad) {
      localThrust = this.applyDeadzone(pad.axes[0] ?? 0, -(pad.axes[1] ?? 0));
      const right = this.applyDeadzone(pad.axes[2] ?? 0, -(pad.axes[3] ?? 0));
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
    const cos = Math.cos(facing);
    const sin = Math.sin(facing);
    // Rotate the local stick into world space: forward = (cos, sin), right = (sin, -cos).
    const thrust: Vec2 = {
      x: cos * localThrust.y + sin * localThrust.x,
      y: sin * localThrust.y - cos * localThrust.x,
    };
    const reticle = this.config.mining.aimReticleDistance;
    const aimPoint: Vec2 = {
      x: ship.x + cos * reticle,
      y: ship.y + sin * reticle,
    };

    return {
      thrust,
      aimDirection,
      aimPoint,
      mine,
      interactPressed: this.pendingInteract,
      cancelPressed: this.pendingCancel,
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
    if (!keyEvent.repeat) {
      if (keyEvent.code === 'KeyE') this.pendingInteract = true;
      if (keyEvent.code === 'Escape') this.pendingCancel = true;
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
          if (index === 1) this.pendingCancel = true;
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

  private applyDeadzone(ax: number, ay: number): Vec2 {
    const magnitude = Math.hypot(ax, ay);
    if (magnitude <= this.thresholds.gamepadDeadzone) {
      return { x: 0, y: 0 };
    }
    const scaled = Math.min(
      1,
      (magnitude - this.thresholds.gamepadDeadzone) /
        (1 - this.thresholds.gamepadDeadzone),
    );
    return { x: (ax / magnitude) * scaled, y: (ay / magnitude) * scaled };
  }

  private normalizeThrust(x: number, y: number): Vec2 {
    const length = Math.hypot(x, y);
    if (length > 1) {
      return { x: x / length, y: y / length };
    }
    return { x, y };
  }
}
