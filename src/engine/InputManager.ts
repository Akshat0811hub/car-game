export interface InputCallbacks {
  onPauseToggle: () => void;
  onMuteToggle: () => void;
  onSpaceAction: () => void;
  onUserInteraction: () => void;
}

/**
 * Handles desktop keyboard (A/D, Arrows, W/S, Space, P/Esc, M) and mobile touch
 * (smooth drag steering OR left/right tap zones + touch Nitro & Brake buttons).
 */
export class InputManager {
  private keys = new Set<string>();
  private touchNitro = false;
  private touchBrake = false;

  // Touch steering state
  private activePointerId: number | null = null;
  private pointerMode: 'none' | 'tap' | 'drag' = 'none';
  private pointerStartX = 0;
  private pointerCurrentX = 0;
  private pointerTargetRatio: number | null = null;
  private pointerTapDir = 0; // -1 left, +1 right

  private readonly canvas: HTMLCanvasElement;
  private readonly nitroButton: HTMLButtonElement | null;
  private readonly brakeButton: HTMLButtonElement | null;
  private readonly callbacks: InputCallbacks;

  constructor(
    canvas: HTMLCanvasElement,
    nitroButton: HTMLButtonElement | null,
    brakeButton: HTMLButtonElement | null,
    callbacks: InputCallbacks
  ) {
    this.canvas = canvas;
    this.nitroButton = nitroButton;
    this.brakeButton = brakeButton;
    this.callbacks = callbacks;
    this.bindEvents();
  }

  /** Horizontal steering axis in [-1, 1] for keyboard or tap-zones */
  getSteerAxis(): number {
    const left = this.keys.has('ArrowLeft') || this.keys.has('KeyA');
    const right = this.keys.has('ArrowRight') || this.keys.has('KeyD');

    let axis = 0;
    if (left) axis -= 1;
    if (right) axis += 1;

    if (axis === 0 && this.pointerMode === 'tap') {
      axis = this.pointerTapDir;
    }

    return axis;
  }

  /**
   * When user drags their finger directly on the canvas, returns the canvas X
   * coordinate they are dragging toward; otherwise null.
   */
  getDragTargetX(): number | null {
    if (this.pointerMode === 'drag' && this.pointerTargetRatio !== null) {
      return this.pointerTargetRatio * this.canvas.clientWidth;
    }
    return null;
  }

  /** Up Arrow, W, Space, Shift, or Touch Nitro activates Nitro boost */
  isNitroPressed(): boolean {
    return (
      this.keys.has('ArrowUp') ||
      this.keys.has('KeyW') ||
      this.keys.has('Space') ||
      this.keys.has('ShiftLeft') ||
      this.keys.has('ShiftRight') ||
      this.touchNitro
    );
  }

  /** Down Arrow, S, or Touch Brake slows the car */
  isBrakePressed(): boolean {
    return this.keys.has('ArrowDown') || this.keys.has('KeyS') || this.touchBrake;
  }

  clearTransient(): void {
    this.keys.clear();
    this.touchNitro = false;
    this.touchBrake = false;
    this.nitroButton?.classList.remove('active');
    this.brakeButton?.classList.remove('active');
    this.resetPointer();
  }

  private resetPointer(): void {
    this.activePointerId = null;
    this.pointerMode = 'none';
    this.pointerTargetRatio = null;
    this.pointerTapDir = 0;
  }

  private isTypingTarget(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) return false;
    const tag = target.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
  }

  private bindEvents(): void {
    window.addEventListener('keydown', this.handleKeyDown, { passive: false });
    window.addEventListener('keyup', this.handleKeyUp);

    this.canvas.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.handlePointerUp);

    if (this.nitroButton) {
      this.nitroButton.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        e.preventDefault();
        this.callbacks.onUserInteraction();
        this.touchNitro = true;
        this.nitroButton?.classList.add('active');
      });
      const releaseNitro = () => {
        this.touchNitro = false;
        this.nitroButton?.classList.remove('active');
      };
      this.nitroButton.addEventListener('pointerup', releaseNitro);
      this.nitroButton.addEventListener('pointercancel', releaseNitro);
      this.nitroButton.addEventListener('pointerleave', releaseNitro);
    }

    if (this.brakeButton) {
      this.brakeButton.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        e.preventDefault();
        this.callbacks.onUserInteraction();
        this.touchBrake = true;
        this.brakeButton?.classList.add('active');
      });
      const releaseBrake = () => {
        this.touchBrake = false;
        this.brakeButton?.classList.remove('active');
      };
      this.brakeButton.addEventListener('pointerup', releaseBrake);
      this.brakeButton.addEventListener('pointercancel', releaseBrake);
      this.brakeButton.addEventListener('pointerleave', releaseBrake);
    }
  }

  private readonly handleKeyDown = (e: KeyboardEvent): void => {
    // Do not hijack typing in profile name or custom color inputs
    if (this.isTypingTarget(e.target)) {
      return;
    }

    this.callbacks.onUserInteraction();

    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(e.code)) {
      e.preventDefault();
    }

    if (!e.repeat) {
      if (e.code === 'KeyP' || e.code === 'Escape') {
        this.callbacks.onPauseToggle();
        return;
      }
      if (e.code === 'KeyM') {
        this.callbacks.onMuteToggle();
        return;
      }
      if (e.code === 'Space') {
        this.callbacks.onSpaceAction();
      }
    }

    this.keys.add(e.code);
  };

  private readonly handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private readonly handlePointerDown = (e: PointerEvent): void => {
    this.callbacks.onUserInteraction();
    if (this.activePointerId !== null) return;

    const rect = this.canvas.getBoundingClientRect();
    const relX = e.clientX - rect.left;

    this.activePointerId = e.pointerId;
    this.pointerStartX = relX;
    this.pointerCurrentX = relX;
    this.pointerMode = 'tap';
    this.pointerTapDir = relX < rect.width * 0.5 ? -1 : 1;
    this.pointerTargetRatio = rect.width > 0 ? relX / rect.width : null;
  };

  private readonly handlePointerMove = (e: PointerEvent): void => {
    if (e.pointerId !== this.activePointerId) return;

    const rect = this.canvas.getBoundingClientRect();
    const relX = e.clientX - rect.left;
    this.pointerCurrentX = relX;

    if (this.pointerMode === 'tap' && Math.abs(relX - this.pointerStartX) > 14) {
      this.pointerMode = 'drag';
    }

    if (this.pointerMode === 'drag' && rect.width > 0) {
      this.pointerTargetRatio = Math.max(0, Math.min(1, this.pointerCurrentX / rect.width));
    }
  };

  private readonly handlePointerUp = (e: PointerEvent): void => {
    if (e.pointerId !== this.activePointerId) return;
    this.resetPointer();
  };
}
