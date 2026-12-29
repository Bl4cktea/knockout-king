/** Graphics levels, lightest first. Nothing here changes how a fight plays. */
export interface Quality {
  /** Upper limit on canvas pixels per CSS pixel, and on pixels altogether for large screens. */
  pixelRatio: number;
  maxPixels: number;
  /** Upper limit on the pixels of the scoreboard layer, which stays sharper than the scene. */
  hudPixels: number;
  /** Shadow map size, or 0 for no shadows. */
  shadow: number;
  /** Rows of spectators. */
  crowdRows: number;
  /** Finer spectators, and comic outlines on walls and furniture as well as on the boxers. */
  fineCrowd: boolean;
  outlines: boolean;
  /** How finely boxers are modelled, 1 being for close-ups. */
  detail: number;
  /** Size of the drawn face's picture, as a share of full size, and redraws per second. */
  face: number;
  faceRate: number;
}

export const QUALITY: readonly [Quality, Quality, Quality] = [
  {
    pixelRatio: 1,
    maxPixels: 0.6e6,
    hudPixels: 0.8e6,
    shadow: 0,
    crowdRows: 3,
    fineCrowd: false,
    outlines: false,
    detail: 0.45,
    face: 0.5,
    faceRate: 8,
  },
  {
    pixelRatio: 1.25,
    maxPixels: 1e6,
    hudPixels: 1.1e6,
    shadow: 512,
    crowdRows: 5,
    fineCrowd: false,
    outlines: true,
    detail: 0.6,
    face: 0.625,
    faceRate: 12,
  },
  {
    pixelRatio: 1.5,
    maxPixels: 1.6e6,
    hudPixels: 1.4e6,
    shadow: 1024,
    crowdRows: 7,
    fineCrowd: true,
    outlines: true,
    detail: 0.72,
    face: 0.75,
    faceRate: 15,
  },
];

export interface Device {
  cores: number;
  /** Gigabytes, where the browser tells. */
  memory?: number;
  touch: boolean;
  /** Name of the graphics chip, where the browser tells. */
  gpu?: string;
}

// Chips that are a few years old and were not fast then.
const WEAK_GPU = /Adreno \(TM\) [345]\d\d|Mali-(4|T|G31|G51|G52)|PowerVR.*(GE|Rogue)/i;

/**
 * Where to start. Quality only ever goes down, and going down is visible, so phones start in the
 * middle unless they are clearly strong. Almost every phone has eight cores: that alone says little.
 */
export function startLevel(d: Device): 0 | 1 | 2 {
  if (d.gpu && WEAK_GPU.test(d.gpu)) return 0;
  if (!d.touch) return d.cores <= 4 ? 1 : 2;
  if (d.memory !== undefined && d.memory <= 2) return 0;
  // iPhones and iPads name neither their memory nor their exact chip, and even old ones are quick.
  if (d.gpu && /Apple/i.test(d.gpu)) return 2;
  return (d.memory ?? 0) >= 8 && d.cores >= 8 ? 2 : 1;
}

const MIN_FPS = 45;
/** Below this at the lightest level, the 2D view plays better. */
const UNPLAYABLE_FPS = 24;
/** Let shaders compile and the page settle before judging. */
const WARM_UP = 1.5;
const WINDOW = 1.5;
/** A frame this long is a hidden tab or a one-off stall, unless several come in a row. */
const STALL = 0.25;
const AWAY = 1.5;
/** Fewer pixels still, once the lightest level is reached. */
const SCALES = [1, 0.8, 0.65] as const;

/** Lowers the graphics level when a device can't keep up. It never raises it again mid-visit. */
export class Governor {
  private warm = WARM_UP;
  private time = 0;
  private frames = 0;
  private stalls = 0;
  private rung = 0;
  /** The lightest level still can't keep up: the caller should go back to 2D. */
  tooSlow = false;
  constructor(public level: number) {}

  /** Extra cut in canvas size, 1 until the lightest level is still not enough. */
  get scale(): number {
    return SCALES[this.rung] ?? 1;
  }

  /** Something heavy just happened (loading, a rebuild, a pause): don't judge the next moments. */
  settle(): void {
    this.warm = WARM_UP;
    this.time = this.frames = this.stalls = 0;
  }

  /** The scene is now as light as promised, so earlier verdicts no longer count. */
  retry(): void {
    this.tooSlow = false;
    this.settle();
  }

  /** Feed one frame's duration in seconds. Returns true when anything just dropped. */
  sample(dt: number): boolean {
    if (dt <= 0) return false;
    if (dt <= STALL) this.stalls = 0;
    else if (dt > AWAY || ++this.stalls < 3) return false;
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
    // Far too slow: don't make the player sit through every step on the way down.
    let changed = this.drop();
    if (changed && fps < UNPLAYABLE_FPS) this.drop();
    if (!changed) changed = this.tooSlow = fps < UNPLAYABLE_FPS;
    this.warm = WARM_UP / 2;
    return changed;
  }

  private drop(): boolean {
    if (this.level > 0) this.level--;
    else if (this.rung < SCALES.length - 1) this.rung++;
    else return false;
    return true;
  }
}
