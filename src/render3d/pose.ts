import * as THREE from 'three';
import { oppExpr, playerExpr } from '../render/expr';
import { isReducedMotion } from '../settings';
import { isBlocking } from '../sim/geometry';
import { G, O, OG, OH, P } from '../sim/state';
import { clamp, lerp } from '../util/math';
import type { Boxer } from './boxer';
import { breath, fallAt, idleSway, recoil } from './boxer-motion';
import { DODGE, HEAD_Y, YOU_Z } from './layout';

const hand = new THREE.Vector3();
const target = new THREE.Vector3();
const PINK = new THREE.Color('#ff7eb6');
const RED = new THREE.Color('#ff5a4d');
const flag = (on: boolean): number => (on ? 1 : 0);
const LYING = 1.5;
/** Longest arm in the player's own space: normal punch, then star punch. */
export const REACH = [1.9, 2.3] as const;
/** The player steps in and springs up by this much (world units) to land a punch at that reach. */
const LUNGE = [
  [0.82, 0.38],
  [1.0, 0.5],
] as const;

/** Pose the rival from the simulation's own head and glove positions, so tells read the same. */
export function poseOpponent(b: Boxer, faceRate?: number): void {
  const t = G.time;
  const calm = isReducedMotion();
  const { build: k, moods: m } = b;
  m.tick(t);

  const st = O.st;
  const down = st === 'down';
  const up = m.to('idle', flag(st === 'idle' || st === 'taunt'), st === 'tele' ? 25 : 6);
  // Idle movement all but stops for a wind-up, so the wind-up is the only thing moving.
  const live = calm ? 0.3 : 1;
  const own = (0.2 + 0.8 * up) * live * flag(!down);
  const i = idleSway(k.style, t);
  const tired = clamp(1 - O.hp / O.maxhp, 0, 1);
  const hit = clamp(O.hitT / 0.22, 0, 1);
  const kick = recoil(hit);
  const knock = clamp(O.knock / 30, -1, 1);

  // Attacks: coil away from the target, then drive the same shoulder through it.
  const side = O.atk === 'L' ? -1 : 1;
  const wind = m.to('wind', st === 'tele' ? clamp(1.25 - O.timer / O.teleDur, 0, 1) : 0, 22);
  const strike = m.to('strike', flag(st === 'strike'), 32);
  const dazed = m.to('dazed', flag(st === 'stunned'), 10);
  const spent = m.to('spent', flag(st === 'recover'), 10);
  const boast = m.to('boast', flag(st === 'taunt'), 9);
  const cheer = m.to('cheer', flag(G.scene === 'lose'), 5);
  const wobble = Math.sin(t * 5) * dazed;

  // Down he goes; and on the way up, the simulation's own height drives a push off the mat.
  const f = fallAt(down ? O.downT : 0);
  const rise = st === 'getup' || !down ? clamp(O.downY / 330, 0, 1) : 0;
  const flat = down ? f.tip : rise * rise * (3 - 2 * rise);
  const push = Math.sin(rise * Math.PI) * flag(!down);
  const limp = down ? f.limp : rise;
  const thick = k.chest[1] * 0.95;
  b.root.rotation.x = -flat * LYING;
  b.root.position.set(OH.ox * 0.004, flat * thick, 0);

  const crouch = wind * 0.14 + dazed * 0.16 + spent * 0.1 + f.buckle * k.hip * 0.7 + push * 0.55;
  const air = breath(k.style, t, tired) * (calm ? 0.5 : 1);
  const { torso } = b;
  torso.position.set(
    i.side * own + wobble * 0.13 + wind * side * 0.12 + boast * Math.sin(t * 4.5) * 0.08 * live,
    k.hip - crouch + i.bob * own - Math.max(0, kick) * 0.05,
    strike * 0.3 - wind * 0.12 - Math.max(0, kick) * 0.14,
  );
  torso.rotation.set(
    i.lean * own +
      strike * 0.24 -
      wind * 0.06 +
      spent * 0.26 +
      dazed * 0.1 +
      push * 0.7 -
      kick * 0.3,
    i.twist * own +
      side * (wind * 0.42 - strike * 0.55) +
      OH.ox * 0.004 * hit -
      kick * knock * 0.45,
    i.roll * own - OH.rot * 0.4 - wobble * 0.14 - wind * side * 0.09 - boast * i.side * 0.8,
  );
  // Chest fills on a breath; a hard hit squashes the whole trunk and it springs back.
  const squash = kick * 0.1;
  torso.scale.set(1 + air + squash, 1 + air * 0.4 - squash, 1 + air * 1.8 + squash);

  const preen = k.style === 'gabby' ? boast : 0;
  b.settle(OH.ox * 0.007, -OH.oy * 0.01, limp * 0.16 * k.headSize - kick * 0.16);
  b.head.rotation.set(
    i.nod * own - kick * 0.42 + spent * 0.2 + wind * 0.1 - cheer * 0.25 + (limp - push) * 0.12,
    -O.knock * 0.022 * hit + OH.ox * 0.006 + preen * Math.sin(t * 3) * 0.4 * live,
    -OH.rot + limp * 0.22 - preen * 0.16,
  );
  const s = k.headSize;
  const pop = 0.17 * kick;
  b.head.scale.set(s * (1 + pop), s * (1 - pop), s * (1 + pop * 0.5));

  for (const n of [0, 1] as const) {
    const sign = n ? 1 : -1;
    const g = n ? OG.R : OG.L;
    const reach = Math.max(0, g.s - 1);
    hand.set(g.x * 0.0115, HEAD_Y + k.headUp - g.y * 0.01, 0.82 + reach);
    // Bigger rivals hold their guard as wide as their shoulders allow.
    if (Math.abs(g.x) < 100) hand.x += sign * Math.max(0, k.span - 1) * 0.35 * (1 - strike);
    let glow = g.glow;
    if (preen > 0.01) {
      // One glove smooths the hair, the other rests on a hip.
      if (n) target.set(k.seat[0] + 0.42, k.hip + 0.32, 0.3);
      else target.set(-0.5, HEAD_Y + k.headUp + 0.86, 0.5 + Math.sin(t * 6) * 0.12);
      hand.lerp(target, preen);
    }
    if (cheer > 0.01) {
      const pump = calm ? 0 : Math.abs(Math.sin(t * 5 + n * 1.2)) * 0.3;
      target.set(sign * (k.span + 0.35), HEAD_Y + k.headUp + 0.95 + pump, 0.25);
      hand.lerp(target, cheer);
      glow *= 1 - cheer;
    }
    if (limp > 0.01) {
      // Arms fly up on the way over, then flop out to the sides.
      target.set(sign * (k.span + 0.65), k.shoulder - 0.1 + f.tip * 0.3 * n, 0.1);
      target.z += Math.sin(limp * Math.PI) * 0.8;
      hand.lerp(target, limp);
    }
    b.hand(n, hand, 1 + reach * 0.22, glow);

    // Feet stay planted while the hips move; a strike steps in, a fall kicks them up.
    const lead = sign === -1 ? -0.12 : 0.18;
    const step = i.feet[n] * own + f.kick * (n ? 0.75 : 0.5);
    const drive = strike * (sign === side ? 0.3 : 0) - wind * (sign === side ? 0.18 : 0);
    const knee = limp * (n ? 0.5 : 0.05);
    b.foot(
      n,
      sign * k.stance * (1 + dazed * 0.15) - b.root.position.x * flag(!down),
      (down ? 0 : step) + knee * flat,
      lead * (1 - limp) + drive + (down ? step : 0) - flat * thick * 0.3,
      down ? -0.3 * limp : -step * 1.5,
    );
  }

  if (b.belt) b.belt.visible = G.scene === 'title' || G.scene === 'intro';
  const headX = b.root.position.x + b.head.position.x;
  b.dangle(headX + b.head.rotation.y * 0.3, b.head.position.y, calm ? 0 : m.dt);
  b.face(oppExpr(), t, 1 - O.hp / O.maxhp, clamp(O.flash * 5, 0, 0.7) * (calm ? 0.3 : 1), faceRate);
}

/** Pose you, seen from behind. `showFace` skips redrawing a face the camera can't see. */
export function posePlayer(b: Boxer, foe: Boxer, showFace: boolean): void {
  const t = G.time;
  const calm = isReducedMotion();
  const { build: k, moods: m } = b;
  m.tick(t);
  const blocking = isBlocking();
  const won = G.scene === 'win';
  const i = idleSway(k.style, t);
  const tired = clamp(1 - P.hp / 100, 0, 1);
  const own = (calm ? 0.3 : 1) * flag(!won) * (1 - clamp(P.fall * 3, 0, 1)) * (blocking ? 0.3 : 1);
  const winded = m.to('winded', flag(P.winded && !won), 8);
  const guard = m.to('guard', flag(blocking), 20);
  const win = m.to('win', flag(won), 5);
  const hurt = clamp(P.flash / 0.45, 0, 1);
  const jolt = recoil(hurt);
  const swing = P.punch ? Math.sin(Math.PI * clamp(P.punch.t / 0.26, 0, 1)) : 0;
  const big = P.punch?.big ? 1 : 0;
  const [stepIn, spring] = LUNGE[big];
  const lunge = stepIn * swing;
  const arm = P.punch ? P.punch.hand * swing : 0;

  // How far the dodge still has to go doubles as how fast it is moving. You face away from the
  // camera, so your own left and right are mirrored: this is in your own space.
  const rush = -(P.dodge * 80 - P.x) / 80;
  const slip = -P.x / 80;

  // Knocked down: to the knees first, then onto your face. Mashing brings you back up the same way.
  const kneel = clamp(P.fall / 0.5, 0, 1);
  const flat = clamp((P.fall - 0.5) / 0.4, 0, 1) ** 1.5;
  const jump = calm ? 0 : Math.abs(Math.sin(t * 5.5)) * win;

  b.root.position.set(P.x * DODGE, jump * 0.22 + flat * 0.22 + spring * swing, YOU_Z - lunge);
  // Winners turn round to the crowd.
  // The win camera comes round to your front, so you only half turn towards it.
  b.root.rotation.set(0, Math.PI - win * 0.25, 0);
  b.root.rotation.x = -flat * 1.35;

  const tuck = Math.abs(slip) * 0.2 + guard * 0.14 + winded * 0.12 + Math.abs(jolt) * 0.06;
  const heave = breath(k.style, t, Math.max(tired * 0.6, winded)) * (calm ? 0.5 : 1);
  const { torso } = b;
  torso.position.set(
    i.side * own + slip * 0.16 + arm * 0.52,
    k.hip - tuck - kneel * (1 - flat * 0.6) * 0.62 + i.bob * own + heave * 0.6 * winded,
    -jolt * 0.16 + swing * 0.12 + slip * slip * -0.05,
  );
  torso.rotation.set(
    i.lean * own +
      0.06 +
      guard * 0.12 +
      winded * 0.42 +
      swing * 0.12 -
      jolt * 0.32 +
      kneel * (1 - flat) * 0.5 -
      win * 0.12,
    i.twist * own + arm * 0.62 + slip * 0.3,
    i.roll * own - slip * 0.34 - rush * 0.16 + jolt * 0.12 + kneel * (1 - flat) * 0.1,
  );
  const squash = jolt * 0.1 + Math.abs(rush) * 0.04;
  torso.scale.set(1 + heave + squash, 1 + heave * 0.4 - squash, 1 + heave * 1.8 + squash);

  b.settle(-slip * 0.06 + arm * 0.12, -guard * 0.12 - winded * 0.06, winded * 0.12 + guard * 0.05);
  b.head.rotation.set(
    guard * 0.1 + winded * 0.42 + kneel * 0.4 - jolt * 0.5 - win * 0.16,
    arm * 0.12 - slip * 0.12,
    slip * 0.2 - arm * 0.22 + jolt * 0.18 + win * Math.sin(t * 5.5) * 0.07,
  );
  const pop = jolt * 0.12;
  b.head.scale.set(k.headSize * (1 + pop), k.headSize * (1 - pop), k.headSize);

  b.root.updateMatrixWorld(true);
  // A knocked-down rival falls away, but the punch still ends where it landed.
  if (O.st !== 'down') foe.head.getWorldPosition(b.mark);
  for (const side of [-1, 1] as const) {
    const bob = Math.sin(t * 5 + side) * 0.04 * (calm ? 0.3 : 1);
    hand.set(-side * 0.72, 2.75 + bob, 0.8);
    hand.lerp(target.set(-side * 0.86, 3.5, 0.7), guard);
    hand.x += slip * 0.14;
    hand.lerp(target.set(-side * 0.66, 1.72 + heave * 3, 0.72), winded * (1 - guard));
    let size = 1.1 + guard * 0.2;
    let glow = P.counterWin > 0 ? 0.5 : 0;
    if (P.punch?.hand === side) {
      target.copy(b.mark);
      // Round the cheek, and past your own head as the camera sees it.
      target.x += side * (big ? 0.35 : 0.55);
      target.y -= 0.15;
      target.z += 0.85;
      hand.lerp(b.root.worldToLocal(target), swing);
      b.within(side < 0 ? 1 : 0, hand, REACH[big]);
      size += swing * (P.punch.big ? 0.9 : 0.25);
      if (P.punch.big) glow = swing;
    }
    if (kneel > 0) {
      // Gloves go to the mat to push up from.
      target.set(-side * lerp(0.8, 1.05, flat), lerp(0.42, 2.7, flat), lerp(0.85, 0.35, flat));
      hand.lerp(target, kneel);
    }
    if (win > 0.01) {
      const pump = calm ? 0 : Math.sin(t * 11 + side) * 0.1;
      hand.lerp(target.set(-side * 1.12, 4.25 + pump, 0.1), win);
    }
    const n = side < 0 ? 1 : 0;
    b.hand(n, hand, size, glow);

    // The foot on the side you leave trails behind; the other one leads, off the mat.
    const own1 = -side;
    const leading = rush * own1 > 0;
    const travel = clamp(rush, -1, 1);
    b.foot(
      n,
      own1 * k.stance - travel * (leading ? 0.1 : 0.55) + arm * own1 * 0.05,
      i.feet[n] * own + Math.abs(travel) * (leading ? 0.16 : 0.03) + flat * 0.1 - jump * 0.05,
      (n ? 0.22 : -0.2) -
        kneel * (n ? 0.5 : 0.75) * (1 - flat * 0.75) +
        (n ? 1 : -1) * swing * 0.05 -
        (own1 * arm > 0 ? 0.9 : 0.1) * lunge,
      kneel * 0.9 + (leading ? -Math.abs(travel) * 0.4 : Math.abs(travel) * 0.4) + jump * 0.4,
    );
  }
  if (winded > 0.02 || hurt > 0) b.tint(hurt > 0 ? RED : PINK, Math.max(hurt * 0.5, winded * 0.45));
  else b.tint(PINK, 0);
  b.dangle(b.root.position.x * 1.2 + b.head.position.x, b.head.position.y, calm ? 0 : m.dt);
  if (showFace) b.face(playerExpr(), t, 1 - P.hp / 100, 0);
}
