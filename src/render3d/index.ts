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
import { poseOpponent, posePlayer } from './pose';
import { Governor, QUALITY } from './quality';
import type { Quality } from './quality';

/** Vertical field of view, in degrees, on a 4:3 or wider screen. */
const FOV = 45;

const lookKey = (l: Look): string => JSON.stringify(l);

/** A boxer that is rebuilt whenever the wardrobe changes what they look like. */
class Corner {
  boxer!: Boxer;
  private key = '';
  constructor(
    private scene: THREE.Scene,
    private place: (b: Boxer) => void,
  ) {}
  /** Returns true when the boxer was rebuilt. */
  sync(look: Look, build: string): boolean {
    const key = build + lookKey(look);
    if (key === this.key) return false;
    if (this.key) this.boxer.dispose();
    this.key = key;
    this.boxer = new Boxer(look, build);
    this.place(this.boxer);
    this.scene.add(this.boxer.root);
    return true;
  }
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
  private arena!: Arena;
  private arenaKey = '';
  private speed = 1;
  private size = { w: 0, h: 0 };
  private foe: Corner;
  private you: Corner;

  constructor(canvas: HTMLCanvasElement, context: WebGL2RenderingContext) {
    this.renderer = new THREE.WebGLRenderer({ canvas, context });
    this.renderer.shadowMap.enabled = true;
    this.governor = new Governor((navigator.hardwareConcurrency || 8) <= 4 ? 1 : 2);
    this.scene.background = new THREE.Color('#070919');
    this.scene.fog = new THREE.Fog('#070919', 12, 32);
    this.scene.add(this.impact.root);
    this.foe = new Corner(this.scene, () => undefined);
    this.you = new Corner(this.scene, (b) => {
      b.root.rotation.y = Math.PI;
      b.root.scale.setScalar(0.66);
      b.root.position.z = YOU_Z;
    });
    canvas.addEventListener('webglcontextlost', () => (this.lost = true));
    canvas.addEventListener('webglcontextrestored', () => (this.lost = false));
    this.sync();
    this.renderer.compile(this.scene, this.cam);
  }

  private get quality(): Quality {
    return QUALITY[this.governor.level as 0 | 1 | 2];
  }

  /** Too slow to play even at the lightest graphics. */
  get tooSlow(): boolean {
    return this.governor.tooSlow;
  }

  /** Bring the venue and both boxers in line with the current bout, wardrobe and quality. */
  private sync(): boolean {
    const id = G.selectedFighter.id;
    const build = venueFor(id);
    const key = `${build.name}|${this.governor.level}`;
    if (key !== this.arenaKey) {
      if (this.arenaKey) this.arena.dispose();
      this.arenaKey = key;
      this.arena = build(this.quality);
      this.scene.add(this.arena.root);
      this.applySize();
    }
    this.foe.sync(looks.opp, id);
    return this.you.sync(looks.player, 'player');
  }

  private applySize(): void {
    const { w, h } = this.size;
    if (!w || !h) return;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.quality.pixelRatio));
    this.renderer.setSize(w, h, false);
    this.cam.aspect = w / h;
    // Taller than 4:3 (a phone held upright): widen the view so both boxers' reach still fits.
    const tan = Math.tan((FOV * Math.PI) / 360) * Math.max(1, 4 / 3 / this.cam.aspect);
    this.cam.fov = (Math.atan(tan) * 360) / Math.PI;
    this.cam.updateProjectionMatrix();
  }

  /** Size of the canvas on the page, in CSS pixels. */
  resize(w: number, h: number): void {
    this.size = { w, h };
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

  /** Draw a frame. `raw` is the true frame time in seconds, `now` a running clock in seconds. */
  render(ctx: CanvasRenderingContext2D, raw: number, now: number, scale: number, ox: number): void {
    const calm = isReducedMotion();
    const dt = Math.min(raw, 0.1);
    this.governor.sample(raw);
    const rebuilt = this.sync();
    const { director, cam, arena } = this;

    poseOpponent(this.foe.boxer);
    const faceVisible = rebuilt || director.ko >= 0 || G.scene === 'title' || G.scene === 'win';
    posePlayer(this.you.boxer, this.foe.boxer, faceVisible);
    // A paused fight holds still, camera included.
    if (!G.paused) {
      director.update(cam, dt, now, calm);
      this.impact.update(dt, this.speed, cam, calm);
      arena.update(now, calm ? 0 : director.hype, calm ? 0 : G.shake);
    }
    arena.frontRopes.visible = cam.position.z < 6;
    this.renderer.render(this.scene, cam);
    drawOverlay(ctx, cam, scale, ox, calm);
  }

  dispose(): void {
    this.impact.dispose();
    this.renderer.dispose();
  }
}

/** Start the 3D view, or return null when this browser can't run it. */
export function create3D(canvas: HTMLCanvasElement): View3D | null {
  const context = canvas.getContext('webgl2', {
    alpha: false,
    antialias: true,
    powerPreference: 'high-performance',
  });
  return context && new View3D(canvas, context);
}
