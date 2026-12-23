export type LoopCallback = (dt: number) => void;

/**
 * Locked-feel 60 FPS game loop using requestAnimationFrame with clamped dt.
 * Prevents physics spikes when switching tabs or waking from sleep.
 */
export class GameLoop {
  private rafId: number | null = null;
  private lastTimestamp = 0;
  private running = false;
  private readonly maxDt = 0.05; // Clamp at 50ms (20 FPS floor) so tab switches never jump

  constructor(
    private readonly onUpdate: LoopCallback,
    private readonly onRender: () => void
  ) {}

  start(): void {
    if (this.running) return;
    this.running = true;
    this.lastTimestamp = performance.now();
    this.rafId = requestAnimationFrame(this.tick);
  }

  stop(): void {
    this.running = false;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  resetClock(): void {
    this.lastTimestamp = performance.now();
  }

  private readonly tick = (timestamp: number): void => {
    if (!this.running) return;

    const rawDt = (timestamp - this.lastTimestamp) / 1000;
    this.lastTimestamp = timestamp;

    // Guard against negative or huge dt values
    const dt = rawDt > 0 ? Math.min(rawDt, this.maxDt) : 0;

    this.onUpdate(dt);
    this.onRender();

    this.rafId = requestAnimationFrame(this.tick);
  };
}
