import type * as THREE from 'three';
import type { Moment } from './fx-events';

/** How hard each moment rattles the camera, 0..1. Anything not listed leaves it still. */
const TRAUMA: Partial<Record<Moment, number>> = {
  jab: 0.26,
  guard: 0.16,
  block: 0.24,
  counter: 0.46,
  hurt: 0.62,
  star: 0.78,
  down: 0.85,
  thud: 0.6,
  playerDown: 0.7,
};
/** Which way the camera is knocked: towards the rival when you land one, back when you're hit. */
const KICK: Partial<Record<Moment, number>> = {
  jab: 0.05,
  counter: 0.12,
  star: 0.24,
  hurt: -0.22,
  block: -0.07,
};

/** Seconds from full trauma to perfectly still. */
export const SETTLE = 0.75;
const MAX_MOVE = 0.24;
const MAX_ROLL = 0.028;

/**
 * Camera shake from a single decaying "trauma" value. It runs on real time, so the picture stays
 * alive while the simulation holds its hit-stop.
 */
export class Shake {
  trauma = 0;
  private kick = 0;

  hit(m: Moment): void {
    const t = TRAUMA[m] ?? 0;
    // A hit on top of another adds a little, but no flurry shakes harder than 1.3 of its best hit.
    this.trauma = Math.min(1, Math.max(this.trauma, t + 0.3 * Math.min(this.trauma, t)));
    const k = KICK[m] ?? 0;
    if (Math.abs(k) > Math.abs(this.kick)) this.kick = k;
  }

  stop(): void {
    this.trauma = this.kick = 0;
  }

  /** Nudge a camera that has already been aimed. */
  apply(cam: THREE.Camera, dt: number, now: number): void {
    this.trauma = Math.max(0, this.trauma - dt / SETTLE);
    this.kick *= Math.exp(-11 * dt);
    if (Math.abs(this.kick) < 0.002) this.kick = 0;
    if (this.kick) cam.translateZ(-this.kick);
    if (!this.trauma) return;
    const s = this.trauma ** 2;
    // Two unrelated waves per axis: smooth, but never obviously repeating.
    cam.translateX((Math.sin(now * 47) + Math.sin(now * 29 + 1)) * 0.5 * s * MAX_MOVE);
    cam.translateY((Math.sin(now * 61 + 2) + Math.sin(now * 37)) * 0.5 * s * MAX_MOVE);
    cam.rotateZ(Math.sin(now * 33 + 4) * s * MAX_ROLL);
  }
}
