import { beforeEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { FACE_COUNTS } from '../src/face/config';
import { GABBY } from '../src/fighters/champ';
import { Director } from '../src/render3d/director';
import { buildHair, headGeometry } from '../src/render3d/head';
import { Governor } from '../src/render3d/quality';
import { newFight, selectFighter } from '../src/sim/flow';
import { G, O, P } from '../src/sim/state';

describe('quality governor', () => {
  const feed = (g: Governor, fps: number, seconds: number): boolean => {
    let changed = false;
    for (let i = 0; i < fps * seconds; i++) changed = g.sample(1 / fps) || changed;
    return changed;
  };
  it('steps down when the frame rate stays under 45, and stops at the lightest level', () => {
    const g = new Governor(2);
    expect(feed(g, 30, 5)).toBe(true);
    expect(g.level).toBeLessThan(2);
    feed(g, 30, 30);
    expect(g.level).toBe(0);
  });
  it('leaves a smooth game alone', () => {
    const g = new Governor(2);
    expect(feed(g, 60, 20)).toBe(false);
    expect(g.level).toBe(2);
  });
  it('gives up on 3D only when the lightest level is unplayable', () => {
    const ok = new Governor(0);
    feed(ok, 35, 10);
    expect(ok.tooSlow).toBe(false);
    const bad = new Governor(0);
    feed(bad, 12, 10);
    expect(bad.tooSlow).toBe(true);
  });
  it('ignores the long gaps left by a hidden tab', () => {
    const g = new Governor(2);
    for (let i = 0; i < 200; i++) {
      g.sample(5);
      feed(g, 60, 0.1);
    }
    expect(g.level).toBe(2);
  });
});

describe('director timing', () => {
  let d: Director;
  beforeEach(() => {
    selectFighter(GABBY);
    newFight(GABBY);
    G.scene = 'fight';
    d = new Director();
    d.afterStep();
  });
  it('runs at normal speed by default', () => expect(d.rate(1 / 60)).toBe(1));
  it('slows a knockdown, then returns to normal speed', () => {
    O.st = 'down';
    d.afterStep();
    expect(d.rate(1 / 60)).toBeLessThan(0.3);
    expect(d.ko).toBeGreaterThanOrEqual(0);
    for (let i = 0; i < 180; i++) d.rate(1 / 60);
    expect(d.rate(1 / 60)).toBe(1);
  });
  it('briefly slows a perfect dodge and a star punch', () => {
    P.counterWin = 1.4;
    d.afterStep();
    expect(d.rate(1 / 60)).toBeLessThan(1);
    for (let i = 0; i < 60; i++) d.rate(1 / 60);
    expect(d.rate(1 / 60)).toBe(1);
    P.punch = { hand: 1, t: 0, big: true };
    d.afterStep();
    expect(d.rate(1 / 60)).toBeLessThan(1);
  });
  it('drops knockout slow motion when a new bout starts', () => {
    O.st = 'down';
    d.afterStep();
    newFight(GABBY);
    d.afterStep();
    expect(d.rate(1 / 60)).toBe(1);
    expect(d.ko).toBe(-1);
  });
});

describe('3D heads', () => {
  it('builds every head shape with the face on the front half', () => {
    for (let s = 0; s < FACE_COUNTS.head; s++) {
      const g = headGeometry(s);
      expect(g.groups).toHaveLength(3);
      const pos = g.getAttribute('position') as THREE.BufferAttribute;
      expect([...pos.array].every(Number.isFinite)).toBe(true);
      const uv = g.getAttribute('uv') as THREE.BufferAttribute;
      expect(Math.min(...uv.array)).toBeGreaterThanOrEqual(0);
      expect(Math.max(...uv.array)).toBeLessThanOrEqual(1);
    }
  });
  it('gives every hairstyle except bald its own 3D shape or a painted cap', () => {
    for (let h = 0; h < FACE_COUNTS.hair; h++)
      for (let s = 0; s < FACE_COUNTS.head; s++) {
        const n = buildHair(h, '#333333', s).children.length;
        // 0 is bald and 1 is a buzz cut: both are painted on the head itself.
        if (h > 1) expect(n).toBeGreaterThan(0);
        else expect(n).toBe(0);
      }
  });
});
