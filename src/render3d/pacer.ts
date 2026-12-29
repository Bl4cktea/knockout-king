/** Seconds between pictures of a paused fight: nothing moves, but the wardrobe may change. */
const PAUSED = 0.25;
/** Below this many seconds a frame the screen runs at 100 Hz or more. */
const FAST = 0.0105;

/**
 * Decides which frames are worth drawing. Every one skipped is battery saved and heat avoided, and
 * a hot phone slows itself down.
 */
export class Pacer {
  private seen = true;
  private awake = true;
  private paused = false;
  /** Seconds since the last picture. */
  private owed = 0;
  private pace = 1 / 60;
  private skipped = false;
  private watch: IntersectionObserver | null = null;

  /** `halve` draws every other frame on very fast screens; phones run hot long before 120 a second. */
  constructor(
    canvas: Element | null,
    private halve: boolean,
  ) {
    if (!canvas || typeof IntersectionObserver === 'undefined') return;
    this.watch = new IntersectionObserver((list) => {
      this.see(list[list.length - 1]?.isIntersecting ?? true);
    });
    this.watch.observe(canvas);
  }

  /** Whether any of the picture is on screen. */
  see(seen: boolean): void {
    if (seen && !this.seen) this.awake = true;
    this.seen = seen;
  }

  /** The next frame must be drawn: the canvas changed size, and lost its picture. */
  wake(): void {
    this.awake = true;
  }

  /** Feed every frame's duration. Returns the seconds the picture has to catch up, or 0 to skip. */
  next(raw: number, paused: boolean): number {
    this.owed += raw;
    this.pace += (Math.min(raw, 0.1) - this.pace) * 0.05;
    if (paused !== this.paused) this.awake = true;
    this.paused = paused;
    if (!this.awake) {
      if (!this.seen || (paused && this.owed < PAUSED)) return 0;
      if (!paused && this.halve && this.pace < FAST && !this.skipped) {
        this.skipped = true;
        return 0;
      }
    }
    const due = Math.max(this.owed, 1e-4);
    this.awake = this.skipped = false;
    this.owed = 0;
    return due;
  }

  dispose(): void {
    this.watch?.disconnect();
  }
}
