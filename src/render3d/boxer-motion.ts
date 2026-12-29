import { clamp, damp } from '../util/math';
import type { Build } from './boxer-build';

/** How far the body is from standing square: world units and radians. */
export interface Sway {
  /** Up and down, and side to side. */
  bob: number;
  side: number;
  /** Tilt to the side, shoulders turning, and bending forward. */
  roll: number;
  twist: number;
  lean: number;
  nod: number;
  /** Lift of the right (-x) and left (+x) foot. */
  feet: readonly [number, number];
}

/** Everyone waits for the bell in their own way. */
export function idleSway(style: Build['style'], t: number): Sway {
  const s = Math.sin;
  const hop = (x: number): number => Math.max(0, s(x));
  switch (style) {
    case 'leo': {
      // Up on his toes, swapping feet.
      const b = Math.abs(s(t * 6.6));
      return {
        bob: b * 0.13 - 0.05,
        side: s(t * 3.3) * 0.09,
        roll: s(t * 3.3) * 0.05,
        twist: s(t * 3.3) * 0.14,
        lean: 0.12,
        nod: 0.05,
        feet: [hop(t * 6.6) * 0.13, hop(t * 6.6 + Math.PI) * 0.13],
      };
    }
    case 'ivan':
      // A slow weight shift, like a ship at anchor.
      return {
        bob: -Math.abs(s(t * 1.5)) * 0.05,
        side: s(t * 1.5) * 0.17,
        roll: s(t * 1.5) * 0.09,
        twist: s(t * 1.5 + 0.8) * 0.06,
        lean: 0.1,
        nod: 0.08,
        feet: [hop(t * 1.5) * 0.05, hop(t * 1.5 + Math.PI) * 0.05],
      };
    case 'gabby':
      // Loose hips, chin in the air, always half posing.
      return {
        bob: s(t * 4.4) * 0.03,
        side: s(t * 2.2) * 0.12,
        roll: -s(t * 2.2) * 0.08,
        twist: s(t * 1.1) * 0.16,
        lean: -0.07,
        nod: -0.1,
        feet: [hop(t * 2.2) * 0.05, 0],
      };
    case 'champ':
      // Barely moves. Watches you.
      return {
        bob: s(t * 1.3) * 0.015,
        side: 0,
        roll: 0,
        twist: 0.05,
        lean: 0.05,
        nod: 0.14,
        feet: [0, 0],
      };
    default:
      return {
        bob: Math.abs(s(t * 4.5)) * 0.06 - 0.03,
        side: s(t * 2.25) * 0.05,
        roll: s(t * 2.25) * 0.03,
        twist: s(t * 2.25) * 0.07,
        lean: 0.1,
        nod: 0,
        feet: [hop(t * 4.5) * 0.06, hop(t * 4.5 + Math.PI) * 0.06],
      };
  }
}

/** Breaths: heavier and faster the more tired a boxer is (0..1). */
export const breath = (style: Build['style'], t: number, tired: number): number =>
  Math.sin(t * (style === 'ivan' || style === 'champ' ? 1.7 : 2.4) * (1 + tired * 1.8)) *
  (0.014 + tired * 0.022);

export interface Fall {
  /** 0 standing, 1 flat on the back; a little less while bouncing. */
  tip: number;
  /** Knees giving way, and legs kicking up on landing. */
  buckle: number;
  kick: number;
  /** Arms and head going limp. */
  limp: number;
}

export const FALL_TIME = 0.55;

/** A knockdown, by seconds since the punch: knees go, over he tips, and he bounces once. */
export function fallAt(t: number): Fall {
  const tip = clamp((t - 0.08) / (FALL_TIME - 0.08), 0, 1) ** 2;
  const after = Math.max(0, t - FALL_TIME);
  const bounce = Math.abs(Math.sin(after * 9)) * Math.exp(-after * 5.5);
  return {
    tip: tip - bounce * 0.13,
    buckle: Math.sin(clamp(t / FALL_TIME, 0, 1) * Math.PI) * 0.5,
    kick: bounce * 0.9 + (t < FALL_TIME ? tip * 0.35 : 0),
    limp: clamp(t / FALL_TIME, 0, 1),
  };
}

/** How crooked a hit knocks things, 1 at the punch down to 0, overshooting once on the way. */
export const recoil = (h: number): number => h * Math.cos((1 - h) * 4.2);

/** Follows a point a moment late, for hems and ribbons. Steps are fixed, so slow phones agree. */
export class Trail {
  private pos: number | null = null;
  private vel = 0;
  private spare = 0;
  constructor(
    private stiff: number,
    private drag: number,
    private limit: number,
  ) {}
  /** Returns how far behind the point the loose end is. */
  follow(x: number, dt: number): number {
    if (this.pos === null || Math.abs(x - this.pos) > 3) {
      this.pos = x;
      this.vel = 0;
    }
    this.spare = Math.min(0.1, this.spare + dt);
    for (; this.spare >= 1 / 120; this.spare -= 1 / 120) {
      this.vel += ((x - this.pos) * this.stiff - this.vel * this.drag) / 120;
      this.pos += this.vel / 120;
    }
    return clamp(this.pos - x, -this.limit, this.limit);
  }
}

/** Blends between moods by the fight's own clock, so pausing and slow motion hold still too. */
export class Moods {
  private at: number | null = null;
  private values = new Map<string, number>();
  /** Fight seconds since the last frame. */
  dt = 0;
  tick(time: number): void {
    this.dt = this.at === null ? 0 : clamp(time - this.at, 0, 0.1);
    if (this.at === null) this.values.clear();
    this.at = time;
  }
  /** Ease a named value towards `target`; larger `k` is quicker. The first call jumps there. */
  to(name: string, target: number, k = 9): number {
    const v = this.values.get(name) ?? target;
    const next = v + (target - v) * damp(k, this.dt);
    this.values.set(name, next);
    return next;
  }
}
