import type * as THREE from 'three';
import { clamp } from '../util/math';

type V3 = readonly [number, number, number];

/**
 * One camera move along a straight line. The ring is framed for a 4:3 picture: wider screens show
 * more at the sides and taller ones more above and below, never less. Straight lines keep it easy
 * to prove (see the tests) that no move goes through a rope, a post or a boxer.
 */
export interface Shot {
  from: V3;
  to: V3;
  look: V3;
  lookTo: V3;
  /** Real seconds the move takes; it slows gently to a stop. */
  time: number;
}

/** While the rival topples backwards, away from you. */
export const FALLS: readonly Shot[] = [
  // low hero angle from beside your feet
  {
    from: [2.9, 0.55, 5.3],
    to: [2.6, 0.75, 4.7],
    look: [0, 2.35, -0.4],
    lookTo: [0, 1.4, -1.1],
    time: 2.2,
  },
  // ringside, in profile
  {
    from: [5.05, 1.3, 0.6],
    to: [5, 1.75, -1.6],
    look: [0, 2.4, -0.4],
    lookTo: [0, 1.2, -2],
    time: 2.2,
  },
  // straight down from the lights
  {
    from: [1.2, 7.9, 3],
    to: [0.4, 7.3, 0.6],
    look: [0, 1.6, -1.2],
    lookTo: [0, 0.5, -2.5],
    time: 2.2,
  },
];

/** During the count, with the rival flat on the mat (feet at the centre, head towards the back). */
export const COUNTS: readonly Shot[] = [
  // above, drifting up
  {
    from: [0.9, 6, -0.4],
    to: [-0.5, 6.9, -0.6],
    look: [0, 0.4, -2.6],
    lookTo: [0, 0.4, -2.6],
    time: 9,
  },
  // over the fallen rival's side, looking up at you
  {
    from: [3.7, 1.35, -2.7],
    to: [4.2, 1.6, -2.2],
    look: [0, 1.25, 0.9],
    lookTo: [0, 1.25, 0.7],
    time: 9,
  },
  // down on the mat, by the rival's face
  {
    from: [4.4, 2, -4],
    to: [3.8, 1.6, -3.9],
    look: [0, 0.8, -2.2],
    lookTo: [0, 0.8, -2.5],
    time: 9,
  },
];

/** Where the camera picks the fight up again as the rival rises, before gliding back. */
export const RETURN: V3 = [2.4, 2.4, 5.7];

/** Fill `pos` and `look` with a shot at `t` seconds; `side` (1 or -1) mirrors it. */
export function frameShot(
  s: Shot,
  t: number,
  side: number,
  pos: THREE.Vector3,
  look: THREE.Vector3,
): void {
  const k = 1 - (1 - clamp(t / s.time, 0, 1)) ** 2;
  const mix = (a: V3, b: V3, i: 0 | 1 | 2): number => a[i] + (b[i] - a[i]) * k;
  pos.set(side * mix(s.from, s.to, 0), mix(s.from, s.to, 1), mix(s.from, s.to, 2));
  look.set(side * mix(s.look, s.lookTo, 0), mix(s.look, s.lookTo, 1), mix(s.look, s.lookTo, 2));
}
