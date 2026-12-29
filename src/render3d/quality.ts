/** Graphics levels, lightest first. Nothing here changes how a fight plays. */
export interface Quality {
  /** Upper limit on canvas pixels per CSS pixel. */
  pixelRatio: number;
  /** Shadow map size, or 0 for no shadows. */
  shadow: number;
  /** Rows of spectators. */
  crowdRows: number;
}

export const QUALITY: readonly [Quality, Quality, Quality] = [
  { pixelRatio: 1, shadow: 0, crowdRows: 3 },
  { pixelRatio: 1.25, shadow: 512, crowdRows: 5 },
  { pixelRatio: 1.5, shadow: 1024, crowdRows: 7 },
];

const MIN_FPS = 45;
/** Below this at the lightest level, the 2D view plays better. */
const UNPLAYABLE_FPS = 24;
/** Let shaders compile and the page settle before judging. */
const WARM_UP = 1.5;
const WINDOW = 2;

/** Lowers the graphics level when a device can't keep up. It never raises it again mid-visit. */
export class Governor {
  private warm = WARM_UP;
  private time = 0;
  private frames = 0;
  /** The lightest level still can't keep up: the caller should go back to 2D. */
  tooSlow = false;
  constructor(public level: number) {}

  /** Feed one frame's duration in seconds. Returns true when the level just dropped. */
  sample(dt: number): boolean {
    if (dt <= 0 || dt > 0.25) return false; // hidden tab, pause or a one-off stall
    if (this.warm > 0) {
      this.warm -= dt;
      return false;
    }
    this.time += dt;
    this.frames++;
    if (this.time < WINDOW) return false;
    const fps = this.frames / this.time;
    this.time = this.frames = 0;
    if (fps >= MIN_FPS) return false;
    if (this.level === 0) {
      this.tooSlow = fps < UNPLAYABLE_FPS;
      return false;
    }
    this.level--;
    this.warm = WARM_UP;
    return true;
  }
}
