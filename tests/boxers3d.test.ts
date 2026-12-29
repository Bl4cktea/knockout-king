import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { EXTRA, FACE_COUNTS } from '../src/face/config';
import { PLAYER_LOOK, cloneLook } from '../src/fighters/boxer';
import { CHAMP, GABBY, LEO, ROSTER } from '../src/fighters/champ';
import type { FighterData } from '../src/fighters/types';
import { Boxer } from '../src/render3d/boxer';
import { buildFor } from '../src/render3d/boxer-build';
import { drawnPart } from '../src/render3d/boxer-extras';
import { FALL_TIME, Moods, Trail, fallAt, idleSway, recoil } from '../src/render3d/boxer-motion';
import { HEAD_Y } from '../src/render3d/layout';
import { REACH, poseOpponent, posePlayer } from '../src/render3d/pose';
import { newFight, selectFighter } from '../src/sim/flow';
import { G, O, OG, P } from '../src/sim/state';

// Node has no canvas; geometry and posing don't need a real one.
vi.stubGlobal('document', {
  createElement: () => ({ width: 0, height: 0, getContext: () => null }),
});

const draws = (b: Boxer): number => {
  let n = 0;
  b.root.traverseVisible((o) => {
    if (o instanceof THREE.Sprite) n++;
    if (o instanceof THREE.Mesh) n += Array.isArray(o.material) ? o.material.length : 1;
  });
  return n;
};
/** Both gloves in the boxer's own space, found by the glow each one carries. */
const gloves = (b: Boxer): THREE.Vector3[] => {
  const out: THREE.Vector3[] = [];
  b.root.traverse((o) => {
    if (o instanceof THREE.Sprite && o.parent) out.push(o.parent.position.clone());
  });
  return out;
};
const allFinite = (b: Boxer): boolean => {
  let ok = true;
  b.root.updateMatrixWorld(true);
  b.root.traverse((o) => {
    ok &&= o.matrixWorld.elements.every(Number.isFinite);
  });
  return ok;
};
const bout = (f: FighterData): Boxer => {
  selectFighter(f);
  newFight(f);
  G.scene = 'fight';
  Object.assign(OG.L, { x: -56, y: 84, s: 1, glow: 0 });
  Object.assign(OG.R, { x: 56, y: 84, s: 1, glow: 0 });
  return new Boxer(f.look, f.id);
};
const settle = (pose: () => void): void => {
  for (let i = 0; i < 90; i++) {
    G.time += 1 / 60;
    pose();
  }
};

describe('boxer builds', () => {
  it('gives each rival a clearly different body', () => {
    const [gabby, leo, ivan, champ] = ROSTER.map((f) => buildFor(f.id));
    if (!gabby || !leo || !ivan || !champ) throw new Error('missing build');
    expect(ivan.span).toBeGreaterThan(champ.span);
    expect(champ.span).toBeGreaterThan(leo.span);
    expect(leo.span).toBeGreaterThan(gabby.span);
    expect(champ.chest[0] / champ.waist[0]).toBeGreaterThan(1.7);
    expect(gabby.hip).toBeGreaterThan(ivan.hip);
  });
  it('falls back to an all-round body for shared challengers and odd ids', () => {
    expect(buildFor('challenger')).toEqual(buildFor());
    expect(buildFor('constructor')).toEqual(buildFor());
  });
  it('stays inside the draw call budget with everything worn and glowing', () => {
    for (const id of [...ROSTER.map((f) => f.id), 'player']) {
      const look = cloneLook(PLAYER_LOOK);
      look.face.extras = 31;
      const b = new Boxer(look, id);
      if (b.belt) b.belt.visible = true;
      expect(draws(b)).toBeLessThanOrEqual(45);
    }
  });
  it('builds every hair on every head with sound geometry', () => {
    for (let hair = 0; hair < FACE_COUNTS.hair; hair++)
      for (let head = 0; head < FACE_COUNTS.head; head++) {
        const look = cloneLook(PLAYER_LOOK);
        Object.assign(look.face, { hair, head, nose: hair % 5, facial: hair % 5, extras: 31 });
        new Boxer(look, 'player').root.traverse((o) => {
          if (!(o instanceof THREE.Mesh)) return;
          const g = o.geometry as THREE.BufferGeometry;
          expect(g.getAttribute('position').array.every(Number.isFinite)).toBe(true);
        });
      }
  }, 30_000); // hundreds of boxers: slow on a busy machine
  it('never draws a 3D extra on the skin as well, and keeps the rest', () => {
    const f = { ...PLAYER_LOOK.face, facial: 1, extras: 31 };
    const flat = drawnPart(f);
    expect(flat.extras).toBe(EXTRA.scar | EXTRA.goldTooth);
    expect(flat.hair).toBe(0);
    expect(flat.facial).toBe(0);
    expect(drawnPart({ ...f, facial: 3 }).facial).toBe(3);
  });
});

describe('boxer motion', () => {
  it('drops a knocked-out boxer flat, bounces once and lies still', () => {
    expect(fallAt(0).tip).toBe(0);
    expect(fallAt(FALL_TIME).tip).toBeCloseTo(1);
    expect(fallAt(FALL_TIME + 0.17).tip).toBeLessThan(0.98);
    expect(fallAt(3).tip).toBeCloseTo(1, 3);
    expect(fallAt(3).kick).toBeCloseTo(0, 3);
  });
  it('keeps the Champ still while Leo bounces', () => {
    const travel = (s: 'champ' | 'leo'): number => {
      const v = Array.from({ length: 200 }, (_, i) => idleSway(s, i / 50).bob);
      return Math.max(...v) - Math.min(...v);
    };
    expect(travel('leo')).toBeGreaterThan(travel('champ') * 3);
  });
  it('springs back from a hit, overshooting once', () => {
    expect(recoil(1)).toBe(1);
    expect(recoil(0)).toBeCloseTo(0);
    expect(recoil(0.4)).toBeLessThan(0);
  });
  it('trails ribbons behind a movement and lets them settle at any frame rate', () => {
    for (const fps of [8, 60, 144]) {
      const t = new Trail(130, 11, 0.5);
      t.follow(0, 0);
      expect(t.follow(1, 1 / fps)).toBeLessThan(0);
      let last = 1;
      for (let i = 0; i < fps * 3; i++) last = t.follow(1, 1 / fps);
      expect(Math.abs(last)).toBeLessThan(0.01);
    }
  });
  it('holds moods still while the fight clock is stopped', () => {
    const m = new Moods();
    m.tick(1);
    m.to('a', 0);
    m.tick(1);
    expect(m.to('a', 1)).toBe(0);
    m.tick(1.05);
    expect(m.to('a', 1)).toBeGreaterThan(0);
  });
});

describe('posing', () => {
  beforeEach(() => {
    G.time = 1;
  });
  it('puts the attacking glove exactly where the simulation has it, for every rival', () => {
    for (const f of ROSTER) {
      const b = bout(f);
      Object.assign(O, { st: 'tele', atk: 'L', timer: 0.1, teleDur: 0.6 });
      Object.assign(OG.L, { x: -170, y: 100, s: 1.1, glow: 1 });
      settle(() => poseOpponent(b));
      const [left] = gloves(b);
      expect(left?.x).toBeCloseTo(-170 * 0.0115);
      expect(left?.y).toBeCloseTo(HEAD_Y + b.build.headUp - 1);
      expect(left?.z).toBeCloseTo(0.92);
    }
  });
  it('drops Gabby’s preening at once when she winds up', () => {
    const b = bout(GABBY);
    O.st = 'taunt';
    settle(() => poseOpponent(b));
    expect(gloves(b)[0]?.y).toBeGreaterThan(HEAD_Y + 0.5);
    Object.assign(O, { st: 'tele', atk: 'R', timer: 0.6, teleDur: 0.7 });
    for (let i = 0; i < 9; i++) {
      G.time += 1 / 60;
      poseOpponent(b);
    }
    expect(gloves(b)[0]?.y).toBeLessThan(HEAD_Y);
  });
  it('shows the title belt only before the bout', () => {
    const b = bout(CHAMP);
    G.scene = 'title';
    poseOpponent(b);
    expect(b.belt?.visible).toBe(true);
    G.scene = 'fight';
    poseOpponent(b);
    expect(b.belt?.visible).toBe(false);
    expect(new Boxer(LEO.look, 'leo').belt).toBeNull();
  });
  it('lays a knocked-down rival on the mat', () => {
    const b = bout(LEO);
    Object.assign(O, { st: 'down', downT: 2, downY: 330 });
    settle(() => poseOpponent(b));
    b.root.updateMatrixWorld(true);
    expect(b.head.getWorldPosition(new THREE.Vector3()).y).toBeLessThan(1.2);
  });
  it('lands punches near the head without stretching the arm, even as the rival falls away', () => {
    const foe = bout(CHAMP);
    const you = new Boxer(PLAYER_LOOK, 'player');
    you.root.scale.setScalar(0.66);
    const go = (): void => {
      poseOpponent(foe);
      foe.root.updateMatrixWorld(true);
      posePlayer(you, foe, false);
      you.root.updateMatrixWorld(true);
    };
    for (const big of [false, true]) {
      O.st = 'stunned';
      settle(go);
      const head = foe.head.getWorldPosition(new THREE.Vector3());
      for (const [st, downT] of [
        ['stunned', 0],
        ['down', 0.2],
        ['down', 2],
      ] as const) {
        Object.assign(O, { st, downT });
        for (let t = 0; t <= 0.26; t += 0.02) {
          P.punch = { hand: 1, t, big };
          G.time += 0.02;
          go();
          const p = you.root.worldToLocal(you.gloveAt(0, new THREE.Vector3()));
          const { span, shoulder } = you.build;
          const joint = new THREE.Vector3(-span, shoulder - you.build.hip, 0);
          joint.applyMatrix4(you.torso.matrix);
          expect(p.distanceTo(joint)).toBeLessThanOrEqual(REACH[big ? 1 : 0] + 1e-6);
        }
        P.punch = { hand: 1, t: 0.13, big };
        go();
        // Head radius and glove included, this is contact.
        expect(you.gloveAt(0, new THREE.Vector3()).distanceTo(head)).toBeLessThan(1.35);
      }
      P.punch = null;
    }
  });
  it('survives every player state', () => {
    const foe = bout(CHAMP);
    const you = new Boxer(PLAYER_LOOK, 'player');
    const go = (): void => posePlayer(you, foe, false);
    for (const set of [
      () => Object.assign(P, { winded: true }),
      () => Object.assign(P, { flash: 0.4, stun: 0.5 }),
      () => Object.assign(P, { fall: 1 }),
      () => (G.scene = 'win'),
    ]) {
      set();
      settle(go);
      expect(allFinite(you)).toBe(true);
    }
  });
});
