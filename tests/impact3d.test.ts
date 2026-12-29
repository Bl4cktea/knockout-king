import { beforeEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { STEP } from '../src/config';
import { GABBY } from '../src/fighters/champ';
import { Director, SWEEP_TO } from '../src/render3d/director';
import { PIC } from '../src/render3d/fx-atlas';
import { FightEvents } from '../src/render3d/fx-events';
import type { Moment } from '../src/render3d/fx-events';
import { SETTLE, Shake } from '../src/render3d/fx-shake';
import { Sprites } from '../src/render3d/fx-sprites';
import { DODGE, RING_HALF, RING_Z, YOU_Z } from '../src/render3d/layout';
import { press } from '../src/sim/combat';
import { newFight, selectFighter } from '../src/sim/flow';
import { G, O, P, held } from '../src/sim/state';
import { step } from '../src/sim/step';

const FRAME = 1 / 60;
const ASPECTS = [0.6, 1, 4 / 3, 2.2];

const startFight = (): void => {
  selectFighter(GABBY);
  newFight(GABBY);
  G.scene = 'fight';
  G.banner = null;
  G.shake = 0;
  held.blk = false;
  O.timer = 60;
};

/** The lens index.ts uses: a 4:3 view that grows upwards on taller screens. */
const lens = (aspect: number): THREE.PerspectiveCamera => {
  const tan = Math.tan(Math.PI / 8) * Math.max(1, 4 / 3 / aspect);
  return new THREE.PerspectiveCamera((Math.atan(tan) * 360) / Math.PI, aspect, 0.1, 80);
};

/** Runs the game the way main.ts and index.ts do, one 60 Hz frame at a time. */
class Rig {
  d = new Director();
  now = 0;
  constructor(
    public cam = lens(4 / 3),
    public calm = false,
  ) {}
  frame(): void {
    const h = STEP * this.d.rate(FRAME);
    for (let i = 0; i < 2; i++) {
      step(h);
      this.d.afterStep();
    }
    this.now += FRAME;
    this.d.update(this.cam, FRAME, this.now, this.calm);
    this.cam.updateMatrixWorld(true);
  }
  run(seconds: number, each?: () => void): void {
    for (let i = 0; i < seconds * 60; i++) {
      this.frame();
      each?.();
    }
  }
}

const floor = (): void => {
  O.st = 'stunned';
  O.hp = 1;
  O.timer = 5;
  press('pr');
};

describe('fight moments', () => {
  let e: FightEvents;
  const next = (): Moment[] => {
    step(STEP);
    return [...e.read()];
  };
  beforeEach(() => {
    startFight();
    e = new FightEvents();
    e.read();
  });
  it('tells a jab, a counter and a star punch apart, once each', () => {
    O.st = 'stunned';
    press('pl');
    expect(next()).toEqual(['jab']);
    expect(next()).toEqual([]);
    P.punchCd = O.flash = 0;
    P.punch = null;
    P.counterWin = 1;
    e.read();
    press('pr');
    expect(next()).toEqual(['counter']);
    P.punchCd = O.flash = G.freeze = 0;
    P.stars = 1;
    next();
    press('star');
    expect(next()).toEqual(['star']);
  });
  it('spots a guarded punch and one thrown at a floored rival', () => {
    press('pl');
    expect(next()).toEqual(['guard']);
    P.punchCd = 0;
    O.st = 'getup';
    press('pr');
    expect(next()).toEqual(['whiff']);
  });
  it('spots a perfect dodge, then the miss', () => {
    Object.assign(O, { st: 'tele', atk: 'L', timer: 0.1, strikeDone: false });
    press('dr');
    expect(next()).toEqual(['perfect']);
    const seen: Moment[] = [];
    for (let i = 0; i < 60; i++) seen.push(...next());
    expect(seen).toEqual(['dodge']);
  });
  it('tells a clean hit on you from a blocked one', () => {
    Object.assign(O, { st: 'strike', atk: 'L', timer: 0.01, strikeDone: false });
    expect(next()).toEqual(['hurt']);
    Object.assign(P, { stun: 0, hp: 100 });
    Object.assign(O, { st: 'idle', timer: 60, strikeDone: false });
    expect(next()).toEqual([]);
    held.blk = true;
    Object.assign(O, { st: 'strike', atk: 'S', timer: 0.01, strikeDone: false });
    expect(next()).toEqual(['block']);
    held.blk = false;
  });
  it('reports a knockdown and, later, the body landing', () => {
    floor();
    expect(next()).toEqual(['jab', 'down']);
    const seen: Moment[] = [];
    for (let i = 0; i < 120; i++) seen.push(...next());
    expect(seen).toEqual(['thud']);
  });
});

describe('camera shake', () => {
  const settle = (s: Shake, seconds: number): THREE.PerspectiveCamera => {
    const cam = lens(1);
    for (let i = 0; i <= seconds * 60; i++) {
      cam.position.set(0, 0, 0);
      cam.rotation.set(0, 0, 0);
      s.apply(cam, FRAME, i * FRAME);
    }
    return cam;
  };
  it('always comes back to exactly still', () => {
    const s = new Shake();
    s.hit('star');
    const cam = settle(s, SETTLE + 0.1);
    expect(s.trauma).toBe(0);
    expect(cam.position.length()).toBe(0);
    expect(cam.rotation.z).toBe(0);
  });
  it('caps a pile-up of hits', () => {
    const s = new Shake();
    for (let i = 0; i < 20; i++) s.hit('jab');
    expect(s.trauma).toBeLessThan(0.4);
    for (let i = 0; i < 20; i++) s.hit('down');
    expect(s.trauma).toBe(1);
    const cam = lens(1);
    for (let i = 0; i < 60; i++) {
      cam.position.set(0, 0, 0);
      s.hit('down');
      s.apply(cam, FRAME, i * FRAME);
      expect(cam.position.length()).toBeLessThan(0.45);
    }
  });
});

describe('slow motion', () => {
  /** Real seconds of slow motion after `start`. */
  const slowFor = (start: () => void): number => {
    startFight();
    const d = new Director();
    d.afterStep();
    start();
    d.afterStep();
    let n = 0;
    while (d.rate(0.001) < 1) n++;
    return n / 1000;
  };
  it('keeps the approved lengths for a perfect dodge and a star punch', () => {
    expect(slowFor(() => (P.counterWin = 1.4))).toBeCloseTo(0.4, 2);
    expect(slowFor(() => (P.punch = { hand: 1, t: 0, big: true }))).toBeCloseTo(0.35, 2);
  });
  it('eases a knockdown back up to speed without a jump', () => {
    startFight();
    const d = new Director();
    d.afterStep();
    O.st = 'down';
    d.afterStep();
    let last = d.rate(FRAME);
    expect(last).toBeLessThan(0.2);
    for (let i = 0; i < 180; i++) {
      const r = d.rate(FRAME);
      expect(r).toBeGreaterThanOrEqual(last);
      expect(r - last).toBeLessThan(0.05);
      last = r;
    }
    expect(last).toBe(1);
  });
});

/** Distance from a point to an upright or lying pill. */
const pill = (p: THREE.Vector3, a: [number, number, number], b: [number, number, number]): number =>
  new THREE.Line3(new THREE.Vector3(...a), new THREE.Vector3(...b))
    .closestPointToPoint(p, true, new THREE.Vector3())
    .distanceTo(p);

/** Fails when the camera is inside, or uncomfortably near, anything solid. */
const expectClear = (cam: THREE.PerspectiveCamera): void => {
  const p = cam.position;
  const where = `${G.scene}/${O.st} ${p.toArray().map((n) => n.toFixed(2))}`;
  expect(p.y, where).toBeGreaterThan(0.4);
  // The ropes and posts nearest the viewer are only drawn while the camera is inside z = 6.
  const backs = [RING_Z - RING_HALF];
  if (p.z < 6) backs.push(RING_Z + RING_HALF);
  if (p.y < 3.8) {
    expect(RING_HALF - Math.abs(p.x), where).toBeGreaterThan(0.4);
    for (const z of backs) expect(Math.abs(p.z - z), where).toBeGreaterThan(0.4);
  }
  const you = P.x * DODGE;
  expect(pill(p, [you, 0, YOU_Z], [you, 2.3, YOU_Z]), where).toBeGreaterThan(1);
  const k = Math.min(1, O.downY / 330) * 1.52;
  const top: [number, number, number] = [0, 0.45 + Math.cos(k) * 3.6, -Math.sin(k) * 3.6];
  expect(pill(p, [0, 0.3, 0], top), where).toBeGreaterThan(1.3);
};

const onScreen = (cam: THREE.PerspectiveCamera, x: number, y: number, z: number): THREE.Vector3 =>
  new THREE.Vector3(x, y, z).project(cam);

describe('director shots', () => {
  beforeEach(startFight);

  it.each(ASPECTS)('films three different, clear knockdowns at aspect %f', (aspect) => {
    const rig = new Rig(lens(aspect));
    rig.run(0.5);
    const seen = new Set<string>();
    for (let n = 0; n < 6; n++) {
      O.downs = 0;
      P.punchCd = 0;
      P.x = n % 2 ? 70 : 0;
      floor();
      rig.run(0.4, () => expectClear(rig.cam));
      seen.add(rig.cam.position.toArray().map(Math.round).join());
      // The toppling rival's hips and head stay in the picture.
      for (const s of [0.3, 1]) {
        const k = Math.min(1, O.downY / 330) * 1.52;
        const v = onScreen(rig.cam, 0, Math.cos(k) * 3.4 * s + 0.3, -Math.sin(k) * 3.4 * s);
        expect(Math.abs(v.x)).toBeLessThan(1);
        expect(Math.abs(v.y)).toBeLessThan(1);
      }
      rig.run(3.6, () => expectClear(rig.cam));
      const face = onScreen(rig.cam, 0, 0.6, -3.4);
      if (n % 3 !== 1) expect(Math.max(Math.abs(face.x), Math.abs(face.y))).toBeLessThan(1);
      while (O.st === 'down') {
        rig.frame();
        expectClear(rig.cam);
      }
      expect(O.st).toBe('getup');
      rig.run(2, () => expectClear(rig.cam));
      O.st = 'idle';
      O.timer = 60;
      rig.run(1);
      expect(rig.cam.position.distanceTo(new THREE.Vector3(0, 4.55, 7.7))).toBeLessThan(0.02);
    }
    expect(seen.size).toBeGreaterThanOrEqual(3);
  });

  it.each(ASPECTS)('settles the intro on the fight view before the bell at aspect %f', (aspect) => {
    const rig = new Rig(lens(aspect));
    newFight(GABBY);
    rig.frame();
    const top = onScreen(rig.cam, 0, 4.15, 0.1).y;
    const chin = onScreen(rig.cam, 0, 2.7, 0.1).y;
    expect(top).toBeLessThan(0.45);
    expect(chin).toBeGreaterThan(-0.45);
    while (G.introT < SWEEP_TO + 0.02) {
      rig.frame();
      expectClear(rig.cam);
    }
    const settled = rig.cam.position.clone();
    expect(G.scene).toBe('intro');
    rig.run(0.6);
    expect(G.scene).toBe('fight');
    expect(rig.cam.position.distanceTo(settled)).toBeLessThan(1e-6);
  });

  it('keeps clear of everything on the title, when you are down and when you win', () => {
    const rig = new Rig();
    G.scene = 'title';
    rig.run(25, () => expectClear(rig.cam));
    startFight();
    rig.run(0.2);
    G.playerDown = true;
    rig.run(5, () => expectClear(rig.cam));
    expect(rig.cam.position.y).toBeLessThan(1.6);
    G.playerDown = false;
    rig.run(1.5, () => expectClear(rig.cam));
    O.downs = 1;
    floor();
    while ((G.scene as string) === 'fight') rig.frame();
    expect(G.scene).toBe('win');
    rig.run(20, () => {
      expectClear(rig.cam);
      const head = onScreen(rig.cam, 0, 2.4, YOU_Z);
      expect(Math.max(Math.abs(head.x), Math.abs(head.y))).toBeLessThan(1);
    });
  });

  it('only ever cuts between still views when motion is reduced', () => {
    const rig = new Rig(lens(4 / 3), true);
    const spots = new Set<string>();
    const note = (): void =>
      void spots.add(
        rig.cam.position
          .toArray()
          .map((n) => n.toFixed(3))
          .join(),
      );
    newFight(GABBY);
    rig.run(2, note);
    P.stars = 1;
    O.st = 'stunned';
    O.hp = 5;
    press('star');
    rig.run(8, note);
    // Face, fight, fall, count and rise.
    expect(spots.size).toBeLessThanOrEqual(5);
  });
});

describe('sprite pool', () => {
  it('draws nothing when idle, and never grows', () => {
    const s = new Sprites(new THREE.Texture(), 8);
    s.update(FRAME);
    expect(s.mesh.visible).toBe(false);
    for (let i = 0; i < 30; i++) s.add({ pic: PIC.star, life: 0.2 });
    expect(s.active).toBe(8);
    s.update(FRAME);
    expect(s.mesh.geometry.instanceCount).toBe(8);
    for (let i = 0; i < 20; i++) s.update(FRAME);
    expect(s.active).toBe(0);
    expect(s.mesh.visible).toBe(false);
  });
});
