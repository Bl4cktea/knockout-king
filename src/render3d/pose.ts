import * as THREE from 'three';
import { oppExpr, playerExpr } from '../render/expr';
import { isBlocking } from '../sim/geometry';
import { G, O, OG, OH, P } from '../sim/state';
import { clamp } from '../util/math';
import type { Boxer } from './boxer';
import { DODGE, HEAD_Y, YOU_Z } from './layout';

const hand = new THREE.Vector3();
const target = new THREE.Vector3();

/** Pose the rival from the simulation's own head and glove positions, so tells read the same. */
export function poseOpponent(b: Boxer): void {
  const t = G.time;
  const fallen = clamp(O.downY / 330, 0, 1);
  const hit = O.hitT / 0.22;
  b.root.rotation.x = -fallen * 1.52;
  b.root.position.set(OH.ox * 0.004, fallen * 0.45 + Math.abs(Math.sin(t * 3.6)) * 0.03, 0);
  b.torso.rotation.set(0, OH.ox * 0.008, -OH.rot * 0.4);
  b.head.position.set(OH.ox * 0.007, HEAD_Y - OH.oy * 0.01, 0.1 - hit * 0.25);
  b.head.rotation.set(-hit * 0.25, -O.knock * 0.022 * hit + OH.ox * 0.006, -OH.rot);
  const squash = 1 + 0.12 * hit;
  b.head.scale.set(squash, 2 - squash, 1);
  ([OG.L, OG.R] as const).forEach((g, i) => {
    const reach = Math.max(0, g.s - 1);
    hand.set(g.x * 0.0115, HEAD_Y - g.y * 0.01, 0.82 + reach);
    b.hand(i as 0 | 1, hand, 1 + reach * 0.22, g.glow);
  });
  b.face(oppExpr(), t, 1 - O.hp / O.maxhp, clamp(O.flash * 5, 0, 0.7));
}

/** Pose you, seen from behind. `showFace` skips redrawing a face the camera can't see. */
export function posePlayer(b: Boxer, foe: Boxer, showFace: boolean): void {
  const t = G.time;
  b.root.position.set(P.x * DODGE, -P.fall * 0.9, YOU_Z);
  b.root.rotation.z = P.x * 0.0035 + P.fall * 0.8;
  b.head.rotation.x = P.flash > 0 ? -0.35 : 0;
  const swing = P.punch ? Math.sin(Math.PI * clamp(P.punch.t / 0.26, 0, 1)) : 0;
  b.torso.rotation.y = P.punch ? P.punch.hand * swing * 0.5 : 0;
  b.root.updateMatrixWorld(true);
  for (const side of [-1, 1] as const) {
    // You face away from the camera, so your own left and right are mirrored.
    if (isBlocking()) hand.set(-side * 0.33, 3.15, 0.85);
    else hand.set(-side * 0.72, 2.75 + Math.sin(t * 5 + side) * 0.04, 0.8);
    let size = 1.1;
    let glow = P.counterWin > 0 ? 0.5 : 0;
    if (P.punch?.hand === side) {
      foe.head.getWorldPosition(target);
      target.x += side * 0.25;
      target.y -= 0.15;
      target.z += 0.85;
      hand.lerp(b.torso.worldToLocal(target), swing);
      size += swing * (P.punch.big ? 0.9 : 0.25);
      if (P.punch.big) glow = swing;
    }
    b.hand(side < 0 ? 1 : 0, hand, size, glow);
  }
  if (showFace) b.face(playerExpr(), t, 1 - P.hp / 100, 0);
}
