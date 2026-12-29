import type * as THREE from 'three';
import type { Quality } from '../quality';
import { buildChamp } from './champ';
import { buildClassic } from './classic';
import { buildGabby } from './gabby';
import { buildIvan } from './ivan';
import { buildLeo } from './leo';

/** A venue: everything around the boxers, including its lights. */
export interface Arena {
  root: THREE.Group;
  /** Ropes and posts nearest the camera, hidden while it looks in from that side. */
  frontRopes: THREE.Object3D;
  /** `t` is real seconds, `hype` 0..1, `shake` the simulation's shake (0 when motion is reduced). */
  update(t: number, hype: number, shake: number): void;
  /** Cheap savings in the middle of a bout: keep this share of the crowd. */
  lighten(share: number): void;
  dispose(): void;
}

type Builder = (q: Quality) => Arena;

/** Rivals with a venue of their own. Everyone else fights in the classic hall. */
const VENUES: Record<string, Builder> = {
  gabby: buildGabby,
  leo: buildLeo,
  ivan: buildIvan,
  champ: buildChamp,
};

export const venueFor = (fighterId: string): Builder => VENUES[fighterId] ?? buildClassic;
