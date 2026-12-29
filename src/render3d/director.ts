import * as THREE from 'three';
import { G, O, P } from '../sim/state';
import { DODGE } from './layout';

const KO_SLOW = { time: 1.7, rate: 0.16 };
const STAR_SLOW = { time: 0.35, rate: 0.35 };
const PERFECT_SLOW = { time: 0.4, rate: 0.35 };

/**
 * Watches the fight for big moments and answers with camera moves and slow motion. It only reads the
 * simulation: slow motion is a rate the main loop applies to real time before stepping.
 */
export class Director {
  /** Real seconds since the current knockdown, or -1. */
  ko = -1;
  /** 0 (calm) .. 1 (roaring): how excited the crowd is. */
  hype = 0;
  private slow = 0;
  private slowRate = 1;
  private prev = { down: false, big: false, counter: 0 };
  private pos = new THREE.Vector3(4, 3.4, 6);
  private look = new THREE.Vector3(0, 2.4, 1);
  private wantPos = new THREE.Vector3();
  private wantLook = new THREE.Vector3();

  private slowDown(s: { time: number; rate: number }): void {
    this.slow = s.time;
    this.slowRate = s.rate;
  }

  /** Call after every simulation step, so no event is missed between frames. */
  afterStep(): void {
    const down = O.st === 'down';
    const big = !!P.punch?.big;
    if (G.scene === 'intro') this.slow = 0;
    else if (down && !this.prev.down) {
      this.slowDown(KO_SLOW);
      this.ko = 0;
    } else if (!down && big && !this.prev.big) this.slowDown(STAR_SLOW);
    else if (P.counterWin > this.prev.counter + 0.5) this.slowDown(PERFECT_SLOW);
    if (!down && G.scene !== 'win') this.ko = -1;
    this.prev.down = down;
    this.prev.big = big;
    this.prev.counter = P.counterWin;
  }

  /** Speed of the simulation for the next `dt` real seconds. */
  rate(dt: number): number {
    if (this.slow <= 0) return 1;
    this.slow = Math.max(0, this.slow - dt);
    return this.slowRate;
  }

  update(cam: THREE.PerspectiveCamera, dt: number, now: number, calm: boolean): void {
    if (this.ko >= 0) this.ko += dt;
    const excited = this.ko >= 0 || G.scene === 'win' ? 1 : P.counterWin > 0 ? 0.4 : 0;
    this.hype += (excited - this.hype) * Math.min(1, dt * 4);

    const p = this.wantPos;
    const l = this.wantLook;
    let speed: number;
    if (this.ko >= 0) {
      const a = 0.8 + (calm ? 0 : Math.min(this.ko, 7) * 0.12);
      p.set(Math.sin(a) * 5.2, 1.5 + Math.min(this.ko, 3) * 0.75, -1.2 + Math.cos(a) * 5.2);
      l.set(0, 1.9 - Math.min(this.ko, 1.6) * 0.75, -1.4);
      speed = 5;
    } else if (G.scene === 'title') {
      const a = calm ? 0.7 : 0.5 + Math.sin(now * 0.25) * 0.75;
      p.set(Math.sin(a) * 7, 3.2, 1.4 + Math.cos(a) * 7);
      l.set(0, 3, 1.3); // keeps heads clear of the title text
      speed = 3;
    } else {
      const x = P.x * DODGE;
      p.set(x * 0.35, 4.55, 7.7);
      l.set(x * 0.12, 2.35, 0);
      if (!calm && P.punch?.big) p.lerp(l, 0.2);
      else if (!calm && P.counterWin > 0) p.lerp(l, 0.06);
      if (G.playerDown || G.scene === 'lose') p.y -= 1.2;
      speed = G.scene === 'intro' ? 3 : 9;
    }
    // Reduced motion: cut to the new view instead of swooping there.
    const f = calm ? 1 : 1 - Math.exp(-speed * dt);
    this.pos.lerp(p, f);
    this.look.lerp(l, f);
    cam.position.copy(this.pos);
    if (G.shake > 0 && !calm) {
      // Smooth, decaying sway: squared so small hits barely move it.
      const s = Math.min(1, G.shake / 18) ** 2 * 0.16;
      cam.position.x += Math.sin(now * 51) * s;
      cam.position.y += Math.sin(now * 69) * s;
    }
    cam.lookAt(this.look);
  }
}
