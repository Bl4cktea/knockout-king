import * as THREE from 'three';
import type { Look } from '../fighters/types';
import { isReducedMotion } from '../settings';
import { G, looks } from '../sim/state';
import { venueFor } from './arenas';
import type { Arena } from './arenas';
import { Boxer } from './boxer';
import { Director } from './director';
import { Impact } from './impact';
import { YOU_Z } from './layout';
import { drawOverlay } from './overlay';
import { Pacer } from './pacer';
import { poseOpponent, posePlayer } from './pose';
import { Governor, QUALITY, startLevel } from './quality';
import type { Quality } from './quality';
import { disposeTree } from './toon';
import { texturesIn, warmUp } from './warm';

/** Vertical field of view, in degrees, on a 4:3 or wider screen. */
const FOV = 45;

const lookKey = (l: Look): string => JSON.stringify(l);
const isBusy = (): boolean => G.scene === 'intro' || G.scene === 'fight';

/** A boxer that is rebuilt whenever the wardrobe changes what they look like. */
class Corner {
  boxer!: Boxer;
  private key = '';
  constructor(
    private scene: THREE.Scene,
    private place: (b: Boxer) => void,
  ) {}
  /** Returns true when the boxer was rebuilt. */
  sync(look: Look, build: string, q: Quality): boolean {
    const key = `${build}|${q.detail}|${lookKey(look)}`;
    if (key === this.key) return false;
    if (this.key) this.boxer.dispose();
    this.key = key;
    this.boxer = new Boxer(look, build, q.detail, q.face);
    this.place(this.boxer);
    this.scene.add(this.boxer.root);
    return true;
  }
}

/** A venue being made ready off stage while the old one is still on show. */
interface Staged {
  key: string;
  level: number;
  arena: Arena;
  scene: THREE.Scene;
  textures: THREE.Texture[];
  compiled: boolean;
}

/** The 3D view. It reads the simulation and never changes it. */
export class View3D {
  /** The browser took the graphics context away; draw in 2D until it comes back. */
  lost = false;
  readonly renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private cam = new THREE.PerspectiveCamera(FOV, 4 / 3, 0.1, 80);
  private director = new Director();
  private impact = new Impact();
  private governor: Governor;
  private pacer: Pacer;
  private arena!: Arena;
  private arenaKey = '';
  /** Level the venue and boxers were built for. Only cheap savings are made during a bout. */
  private built: number;
  private staged: Staged | null = null;
  /** Something new is on stage and has never been drawn. */
  private cold = true;
  /** The 2D layer on top may now use fewer pixels: measure the page again. */
  refit = false;
  private speed = 1;
  private size = { w: 0, h: 0 };
  private foe: Corner;
  private you: Corner;

  constructor(canvas: HTMLCanvasElement, context: WebGL2RenderingContext) {
    this.renderer = new THREE.WebGLRenderer({ canvas, context });
    this.renderer.shadowMap.enabled = true;
    const touch =
      typeof matchMedia !== 'undefined' &&
      matchMedia('(hover: none) and (pointer: coarse)').matches;
    const info = context.getExtension('WEBGL_debug_renderer_info');
    this.governor = new Governor(
      startLevel({
        cores: navigator.hardwareConcurrency || 8,
        memory: (navigator as { deviceMemory?: number }).deviceMemory,
        touch,
        gpu: info ? String(context.getParameter(info.UNMASKED_RENDERER_WEBGL)) : undefined,
      }),
    );
    this.built = this.governor.level;
    this.pacer = new Pacer(canvas, touch);
    this.scene.background = new THREE.Color('#070919');
    this.scene.fog = new THREE.Fog('#070919', 12, 32);
    this.scene.add(this.impact.root);
    this.foe = new Corner(this.scene, () => undefined);
    this.you = new Corner(this.scene, (b) => {
      b.root.rotation.y = Math.PI;
      b.root.scale.setScalar(0.66);
      b.root.position.z = YOU_Z;
      b.layer(-2);
    });
    canvas.addEventListener('webglcontextlost', () => (this.lost = true));
    canvas.addEventListener('webglcontextrestored', () => (this.lost = false));
    this.sync();
  }

  /** Compile every shader without holding up the page. */
  async prepare(): Promise<this> {
    await this.renderer.compileAsync(this.scene, this.cam);
    this.governor.settle();
    return this;
  }

  /** What the scene is built for. */
  private get quality(): Quality {
    return QUALITY[this.built as 0 | 1 | 2];
  }

  /** What can be saved at once, without building anything. */
  private get target(): Quality {
    return QUALITY[this.governor.level as 0 | 1 | 2];
  }

  /** Upper limit on the pixels of the 2D layer on top. */
  get hudPixels(): number {
    return this.target.hudPixels;
  }

  /** Too slow to play even at the lightest graphics. */
  get tooSlow(): boolean {
    return this.governor.tooSlow && this.built === this.governor.level;
  }

  /** Bring the venue and both boxers in line with the current bout, wardrobe and quality. */
  private sync(): boolean {
    const id = G.selectedFighter.id;
    const build = venueFor(id);
    const busy = isBusy();
    // Rebuilding for a lower level waits until the bout is over and its result is on the page.
    const calmNow = G.scene === 'title' || (!busy && !G.banner);
    const level = calmNow || !this.arenaKey ? this.governor.level : this.built;
    const key = `${build.name}|${level}`;
    if (key !== this.arenaKey) {
      if (this.staged?.key !== key) this.stage(key, level, build);
      // Between bouts the old venue stays up until the new one can appear without a stall. A bout
      // that is already starting can't wait for that.
      if (busy || !this.arenaKey || this.isStagedReady()) this.swap();
      else return false;
    } else if (this.staged) this.unstage();
    const foe = this.foe.sync(looks.opp, id, this.quality);
    const you = this.you.sync(looks.player, 'player', this.quality);
    if (foe || you) this.fresh();
    return you;
  }

  private fresh(): void {
    this.cold = true;
    this.governor.settle();
  }

  private stage(key: string, level: number, build: (q: Quality) => Arena): void {
    this.unstage();
    const arena = build(QUALITY[level as 0 | 1 | 2]);
    const scene = new THREE.Scene();
    scene.fog = this.scene.fog;
    scene.add(arena.root);
    const s = { key, level, arena, scene, textures: texturesIn(scene), compiled: false };
    this.staged = s;
    this.governor.settle();
    if (!this.arenaKey) return; // the very first one: prepare() sees to it
    const { renderer, cam } = this;
    // The boxers' shaders depend on the venue's lights, so they are compiled against it too.
    void Promise.all([
      renderer.compileAsync(scene, cam),
      renderer.compileAsync(this.foe.boxer.root, cam, scene),
      renderer.compileAsync(this.impact.root, cam, scene),
    ]).then(() => (s.compiled = true));
  }

  /** Sends one picture a frame to the graphics card. True once everything is there. */
  private isStagedReady(): boolean {
    const s = this.staged;
    if (!s?.compiled) return false;
    const next = s.textures.pop();
    if (next) this.renderer.initTexture(next);
    return !next;
  }

  private swap(): void {
    const s = this.staged;
    if (!s) return;
    if (this.arenaKey) this.arena.dispose();
    this.arena = s.arena;
    this.arenaKey = s.key;
    if (this.built !== s.level) this.governor.retry();
    this.built = s.level;
    this.scene.add(s.arena.root);
    this.staged = null;
    this.applySize();
    this.fresh();
  }

  private unstage(): void {
    this.staged?.arena.dispose();
    this.staged = null;
  }

  /** Make the savings that cost nothing to make, for a drop in the middle of a bout. */
  private lighten(): void {
    this.refit = true;
    this.applySize();
    this.arena.lighten(this.target.crowdRows / this.quality.crowdRows);
  }

  private applySize(): void {
    const { w, h } = this.size;
    if (!w || !h) return;
    const { pixelRatio, maxPixels } = this.target;
    const ratio = Math.min(
      window.devicePixelRatio || 1,
      pixelRatio,
      Math.sqrt(maxPixels / (w * h)),
    );
    this.renderer.setPixelRatio(ratio * this.governor.scale);
    this.renderer.setSize(w, h, false);
    this.cam.aspect = w / h;
    // Taller than wide (a phone held upright): widen the view so both boxers' reach still fits.
    const tan = Math.tan((FOV * Math.PI) / 360) * Math.max(1, 1 / this.cam.aspect);
    this.cam.fov = (Math.atan(tan) * 360) / Math.PI;
    this.cam.updateProjectionMatrix();
    this.pacer.wake();
  }

  /** Size of the canvas on the page, in CSS pixels. */
  resize(w: number, h: number): void {
    this.size = { w, h };
    this.refit = false;
    this.applySize();
  }

  /** Speed of the fight for the next `dt` real seconds (below 1 in slow motion). */
  rate(dt: number): number {
    this.speed = this.director.rate(dt);
    return this.speed;
  }

  afterStep(): void {
    this.director.afterStep();
    this.impact.afterStep(this.foe.boxer);
  }

  /**
   * Draw a frame. `raw` is the true frame time in seconds, `now` a running clock in seconds. Some
   * calls draw nothing, to save the battery: both canvases then simply keep their picture.
   */
  render(ctx: CanvasRenderingContext2D, raw: number, now: number, scale: number, ox: number): void {
    if (G.paused) this.governor.settle();
    else if (this.governor.sample(raw)) this.lighten();
    const due = this.pacer.next(raw, G.paused);
    if (due <= 0) return;
    const calm = isReducedMotion();
    const dt = Math.min(due, 0.1);
    const rebuilt = this.sync();
    const { director, cam, arena } = this;

    poseOpponent(this.foe.boxer, this.target.faceRate);
    const faceVisible = rebuilt || director.ko >= 0 || G.scene === 'title' || G.scene === 'win';
    posePlayer(this.you.boxer, this.foe.boxer, faceVisible);
    // A paused fight holds still, camera included.
    if (!G.paused) {
      director.update(cam, dt, now, calm);
      this.impact.update(dt, this.speed, cam, calm);
      arena.update(now, calm ? 0 : director.hype, calm ? 0 : G.shake);
    }
    arena.frontRopes.visible = cam.position.z < 6;
    if (this.cold && this.size.w) {
      this.cold = false;
      warmUp(this.renderer, this.scene, cam, this.size);
    }
    this.renderer.render(this.scene, cam);
    drawOverlay(ctx, cam, scale, ox, calm);
  }

  /** Free everything, the graphics context included, so the 2D view gets the whole device. */
  dispose(): void {
    this.pacer.dispose();
    this.unstage();
    this.arena.dispose();
    this.foe.boxer.dispose();
    this.you.boxer.dispose();
    this.impact.dispose();
    disposeTree(this.impact.root);
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}

/** Start the 3D view. Resolves once it can be shown without a stall, or to null without WebGL. */
export async function create3D(canvas: HTMLCanvasElement): Promise<View3D | null> {
  const context = canvas.getContext('webgl2', {
    alpha: false,
    antialias: true,
    powerPreference: 'high-performance',
  });
  return context && new View3D(canvas, context).prepare();
}
