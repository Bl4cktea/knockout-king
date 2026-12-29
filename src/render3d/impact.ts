import * as THREE from 'three';
import { isReducedMotion } from '../settings';
import { G, O, P } from '../sim/state';
import type { Boxer } from './boxer';
import { PIC, fxAtlas } from './fx-atlas';
import { FightEvents } from './fx-events';
import type { Moment } from './fx-events';
import { SPACE, Sprites } from './fx-sprites';
import { Stars } from './fx-stars';
import { Trail } from './fx-trail';
import { DODGE, YOU_Z } from './layout';
import { part, toon } from './toon';

const GOLD = '#ffd23f';
const MINT = '#6dffa0';
const SKY = '#7cc8ff';
const RED = '#ff5a4d';
const SWEAT = '#a9e2ff';
const DUST = '#d9d3ea';

/** How far each kind of hit makes the rival tremble while the simulation holds its hit-stop. */
const JOLT: Partial<Record<Moment, number>> = { jab: 0.35, counter: 0.65, star: 1 };

// Looks only, so this doesn't touch the simulation's own random numbers.
const rnd = (a: number, b: number): number => a + Math.random() * (b - a);

/** Everything a punch throws up: comic bursts, shock rings, sweat, dust, shields and stars. */
export class Impact {
  readonly root = new THREE.Group();
  private fx: Sprites;
  private stars = new Stars();
  private trail = new Trail();
  private events = new FightEvents();
  private guard: THREE.Mesh;
  private guardV = new THREE.Vector3();
  private at = new THREE.Vector3();
  private head = new THREE.Vector3();
  private foe: Boxer | null = null;
  private jolt = 0;
  private landed = false;
  private now = 0;
  private aspect = 4 / 3;

  constructor(atlas = fxAtlas()) {
    this.fx = new Sprites(atlas);
    this.guard = part(
      new THREE.TorusGeometry(0.14, 0.06, 10, 16, Math.PI),
      toon('#7dff9b'),
      this.root,
    );
    this.guard.visible = false;
    this.root.add(this.trail.mesh, this.fx.mesh, this.stars.root);
  }

  /** Call after every simulation step. */
  afterStep(foe: Boxer): void {
    this.foe = foe;
    const moments = this.events.read();
    if (G.scene === 'intro' && G.introT < 0.05) this.clear();
    this.guard.visible = O.st === 'down';
    if (O.st !== 'down') this.landed = false;
    if (!moments.length) return;
    const calm = isReducedMotion();
    foe.head.getWorldPosition(this.at);
    this.at.z += 0.8;
    for (const m of moments) {
      if (!calm) this.jolt = Math.max(this.jolt, JOLT[m] ?? 0);
      if (m === 'thud') this.landed = true;
      if (m === 'down') this.dropGuard();
      if (calm) this.soft(m);
      else this.show(m);
    }
  }

  private clear(): void {
    this.fx.clear();
    this.stars.clear();
    this.jolt = 0;
  }

  private dropGuard(): void {
    this.guard.position.copy(this.at);
    this.guard.position.z -= 0.1;
    this.guardV.set(2.2, 4.2, 0.6);
  }

  private show(m: Moment): void {
    const { at } = this;
    const hand = P.punch?.hand ?? 1;
    const youX = P.x * DODGE;
    switch (m) {
      case 'jab':
        this.halo(2.9, GOLD, 0.24);
        this.contact(hand, 1, '#fff3c0', 0.06);
        this.sparks(at.x + hand * 0.2, at.y, at.z, 5, 0.9, '#fff3c0');
        this.sweat(at.x, at.y, at.z - 0.5, hand, 4);
        break;
      case 'counter':
        this.halo(3.7, MINT, 0.32);
        this.contact(hand, 1.3, '#d8ffe6', 0.06);
        this.ring(at.x, at.y, at.z, 3.4, MINT, 0.35);
        this.sparks(at.x + hand * 0.2, at.y, at.z, 9, 1.3, '#d8ffe6');
        this.sweat(at.x, at.y, at.z - 0.5, hand, 7);
        this.stars.burst(at, 3, 2.6);
        break;
      case 'star':
        this.halo(5.2, '#ffb21f', 0.42);
        this.contact(hand, 1.9, '#fff3c0', 0.13);
        this.ring(at.x, at.y, at.z, 6, GOLD, 0.45);
        this.sparks(at.x + 0.2, at.y, at.z, 14, 2, '#fff3c0');
        this.sweat(at.x, at.y, at.z - 0.5, hand, 10);
        this.stars.burst(at, 7, 4);
        this.speedLines(26, 0.42);
        break;
      case 'guard': {
        const x = at.x + hand * 0.35;
        this.shield(x, at.y - 0.55, at.z + 0.6, 1.25, '#cfd6ff');
        this.sparks(x, at.y - 0.55, at.z + 0.6, 6, 0.8, '#ffffff');
        break;
      }
      case 'block':
        this.shield(youX, 2.05, YOU_Z - 0.9, 2.7, SKY);
        this.sparks(youX, 2.3, YOU_Z - 0.9, 8, 1.4, '#d8f0ff');
        break;
      case 'whiff':
        for (let i = 0; i < 3; i++) this.puff(at.x + hand * (0.5 + i * 0.3), 2.9 + i * 0.2, 1.2, i);
        break;
      case 'dodge':
        // Air rushing past where you were.
        for (let i = 0; i < 4; i++)
          this.fx.add({
            pic: PIC.streak,
            x: rnd(-0.6, 0.6),
            y: 1.4 + i * 0.35,
            z: YOU_Z - 0.4,
            vx: -Math.sign(P.x || 1) * 5,
            drag: 6,
            w: 0.35,
            h: 1.5,
            rot: Math.PI / 2,
            life: 0.28,
            color: '#dff3ff',
            alpha: 0.65,
          });
        break;
      case 'perfect':
        this.perfect(youX);
        break;
      case 'hurt':
        this.burst(youX, 2.5, YOU_Z - 0.9, 2.6, RED, 0.26);
        this.sparks(youX, 2.5, YOU_Z - 0.9, 9, 1.5, '#ffd0c0');
        this.sweat(youX, 2.6, YOU_Z, 0, 6);
        break;
      case 'down':
        this.ring(at.x, at.y, at.z, 8, '#ffffff', 0.6);
        this.sweat(at.x, at.y, at.z - 0.3, 0, 10);
        this.speedLines(30, 0.5);
        break;
      case 'thud':
        this.dust(at.x, -1.7, 1.2, 2.3, 16);
        this.stars.burst(this.head.set(at.x, 0.8, -3), 6, 2.6);
        break;
      case 'playerDown':
        this.dust(youX, YOU_Z, 0.9, 0.9, 10);
    }
  }

  /** Reduced motion: the same information as a gentle fade, with nothing flying about. */
  private soft(m: Moment): void {
    const { at, fx } = this;
    const glow = (x: number, y: number, z: number, size: number, color: string): void =>
      fx.add({ pic: PIC.glow, x, y, z, w: size, h: size, life: 0.45, color, alpha: 0.5 });
    const x = P.x * DODGE;
    if (m === 'jab') glow(at.x, at.y, at.z, 1.8, '#fff3c0');
    else if (m === 'counter') glow(at.x, at.y, at.z, 2.6, MINT);
    else if (m === 'star' || m === 'down') glow(at.x, at.y, at.z, 3.4, GOLD);
    else if (m === 'perfect') glow(x, 1.6, YOU_Z - 0.6, 3.4, GOLD);
    else if (m === 'hurt') glow(x, 2.4, YOU_Z - 0.6, 2.4, RED);
    else if (m === 'block') this.shield(x, 2.05, YOU_Z - 0.9, 2.7, SKY, false);
    else if (m === 'guard') this.shield(at.x, at.y - 0.55, at.z + 0.6, 1.25, '#cfd6ff', false);
  }

  /** A comic burst behind the rival's head: it frames their face instead of covering it. */
  private halo(size: number, color: string, life: number): void {
    this.burst(this.at.x, this.at.y, this.at.z - 1.7, size, color, life);
  }

  /** A small burst where the glove lands, `wait` seconds on. A knockdown cuts away before that. */
  private contact(hand: number, size: number, color: string, wait: number): void {
    if (O.st === 'down') return;
    const { x, y, z } = this.at;
    this.burst(x + hand * 0.25, y - 0.1, z, size, color, 0.16, wait);
  }

  private burst(
    x: number,
    y: number,
    z: number,
    size: number,
    color: string,
    life: number,
    wait = 0,
  ): void {
    this.fx.add({
      pic: PIC.burst,
      x,
      y,
      z,
      w: size,
      h: size,
      life,
      wait,
      color,
      pop: true,
      grow: 1.12,
      rot: rnd(-0.5, 0.5),
    });
  }

  private ring(x: number, y: number, z: number, size: number, color: string, life: number): void {
    this.fx.add({
      pic: PIC.ring,
      x,
      y,
      z,
      w: size * 0.2,
      h: size * 0.2,
      grow: 5,
      life,
      color,
      alpha: 0.85,
    });
  }

  private shield(x: number, y: number, z: number, size: number, color: string, pop = true): void {
    this.fx.add({ pic: PIC.shield, x, y, z, w: size, h: size, life: 0.34, color, pop, alpha: 0.9 });
  }

  /** Short lines shooting out of a point. */
  private sparks(x: number, y: number, z: number, n: number, reach: number, color: string): void {
    const turn = rnd(0, 1);
    for (let i = 0; i < n; i++) {
      const a = ((i + turn) / n) * Math.PI * 2;
      const c = Math.cos(a);
      const s = Math.sin(a);
      const len = reach * rnd(0.6, 1);
      this.fx.add({
        pic: PIC.streak,
        x: x + c * reach * 0.7,
        y: y + s * reach * 0.7,
        z,
        vx: c * reach * 9,
        vy: s * reach * 9,
        drag: 9,
        w: 0.32,
        h: len,
        rot: a - Math.PI / 2,
        life: 0.24,
        color,
      });
    }
  }

  private sweat(x: number, y: number, z: number, dir: number, n: number): void {
    for (let i = 0; i < n; i++) {
      const vx = dir * -1.6 + rnd(-2.6, 2.6);
      const size = rnd(0.12, 0.24);
      this.fx.add({
        pic: PIC.drop,
        x: x + rnd(-0.4, 0.4),
        y: y + rnd(0, 0.5),
        z,
        vx,
        vy: rnd(1.5, 4),
        vz: rnd(-0.5, 1),
        gravity: 9,
        w: size,
        h: size * 1.3,
        rot: vx * -0.25,
        spin: vx * -0.5,
        life: 0.75,
        color: SWEAT,
      });
    }
  }

  private puff(x: number, y: number, z: number, i: number): void {
    this.fx.add({
      pic: PIC.puff,
      x,
      y,
      z,
      vy: 0.6,
      w: 0.4,
      h: 0.35,
      grow: 1.7,
      wait: i * 0.03,
      life: 0.35,
      color: '#ffffff',
      alpha: 0.6,
    });
  }

  /** A ring of dust rolling out from a body that hits the mat. `rx` and `rz` are its half sizes. */
  private dust(x: number, z: number, rx: number, rz: number, n: number): void {
    for (let i = 0; i < n; i++) {
      const a = ((i + rnd(-0.3, 0.3)) / n) * Math.PI * 2;
      const c = Math.cos(a);
      const s = Math.sin(a);
      const size = rnd(0.45, 0.8);
      this.fx.add({
        pic: PIC.puff,
        x: x + c * rx,
        y: 0.25,
        z: z + s * rz,
        vx: c * rnd(2, 3.6),
        vy: rnd(0.4, 1.3),
        vz: s * rnd(1, 2),
        drag: 3.5,
        w: size,
        h: size * 0.85,
        grow: 1.9,
        spin: rnd(-1, 1),
        life: rnd(0.6, 0.95),
        color: DUST,
        alpha: 0.8,
      });
    }
    this.fx.add({
      pic: PIC.ring,
      space: SPACE.floor,
      x,
      y: 0.06,
      z,
      w: rx * 1.6,
      h: rz * 1.6,
      grow: 2.4,
      life: 0.5,
      color: '#ffffff',
      alpha: 0.7,
    });
  }

  /** Where you just were, left behind for a moment, and time rippling outwards. */
  private perfect(youX: number): void {
    const to = P.dodge * 80 * DODGE;
    for (let i = 0; i < 2; i++)
      this.fx.add({
        pic: PIC.ghost,
        x: youX + (to - youX) * i * 0.45,
        y: 1.5,
        z: YOU_Z - 0.5,
        w: 2.9,
        h: 3.2,
        rot: -P.dodge * i * 0.12,
        wait: i * 0.04,
        // Gone before the rival's punch comes through.
        life: 0.24 + i * 0.05,
        color: i ? '#b7b0ff' : '#8fe9ff',
        alpha: 0.55,
      });
    for (let i = 0; i < 3; i++)
      this.fx.add({
        pic: PIC.ring,
        space: i ? SPACE.world : SPACE.floor,
        x: youX + (to - youX) * 0.5,
        y: i ? 1.6 : 0.08,
        z: YOU_Z - (i ? 0.7 : 0),
        w: 1,
        h: 1,
        grow: i ? 4.6 : 6,
        wait: i * 0.05,
        life: 0.38,
        color: i === 1 ? '#8fe9ff' : GOLD,
        alpha: 0.75,
      });
  }

  /** Manga lines rushing in from the edges, leaving the middle of the picture clear. */
  private speedLines(n: number, life: number): void {
    for (let i = 0; i < n; i++) {
      const a = ((i + rnd(-0.3, 0.3)) / n) * Math.PI * 2;
      const c = Math.cos(a);
      const s = Math.sin(a);
      const r = rnd(1.15, 1.35);
      this.fx.add({
        pic: PIC.streak,
        space: SPACE.screen,
        x: c * r,
        y: s * r,
        vx: c * 0.5,
        vy: s * 0.5,
        w: rnd(0.1, 0.24),
        h: rnd(0.7, 1.1),
        rot: Math.atan2(s, c * this.aspect) - Math.PI / 2,
        wait: (i % 3) * 0.03,
        life: life * rnd(0.6, 1),
        color: '#fff6d8',
        alpha: 0.75,
      });
    }
  }

  /** `dt` is real seconds and `rate` the current slow-motion speed. */
  update(dt: number, rate: number, cam: THREE.PerspectiveCamera, calm: boolean): void {
    // Never quite as slow as the fight, so things still arc across the view.
    const d = dt * Math.max(rate, 0.4);
    this.now += dt;
    this.aspect = cam.aspect;
    const { foe, guard, guardV } = this;
    this.fx.update(d);
    this.stars.update(d, this.now, this.landed && foe ? foe.head : null, calm);
    if (foe) {
      this.trail.update(foe.head.getWorldPosition(this.head), cam, calm);
      this.jolt = Math.max(0, this.jolt - dt * 5);
      if (this.jolt > 0 && !calm) {
        // Added after the pose, which starts afresh every frame, so nothing can drift.
        const j = this.jolt ** 2;
        foe.root.position.x += Math.sin(this.now * 95) * 0.06 * j;
        foe.root.position.z -= 0.16 * j;
      }
    }
    if (!guard.visible) return;
    guardV.y -= 7 * d;
    guard.position.addScaledVector(guardV, d);
    guard.rotation.x += guardV.length() * d * 1.6;
    if (guard.position.y < 0.1) {
      guard.position.y = 0.1;
      guardV.multiplyScalar(0.4);
      guardV.y = Math.abs(guardV.y);
    }
  }

  dispose(): void {
    this.fx.dispose();
  }
}
