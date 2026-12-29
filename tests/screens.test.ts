import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import html from '../index.html?raw';
import { GABBY, ROSTER } from '../src/fighters/champ';
import { yourTitle } from '../src/render3d/overlay-intro';
import { HUD_H, boxFrom, layoutFor } from '../src/render3d/overlay-screen';
import type { Box } from '../src/render3d/overlay-screen';
import { Pop, Trail, VS, hudShown, vsShown } from '../src/render3d/overlay-state';
import { newFight } from '../src/sim/flow';
import { G, P } from '../src/sim/state';
import { step } from '../src/sim/step';
import { initPad, padState } from '../src/ui-pad';
import { countUp, lossTip, rivalAfter } from '../src/ui-results';
import { VENUES } from '../src/venues';
import { saveView, savedView } from '../src/view-mode';

const box = (w: number, h: number, tr = 0, bl = 0, br = 0): Box => ({ w, h, tr, bl, br });
const rect = (left: number, top: number, width: number, height: number) => ({
  left,
  top,
  width,
  height,
  right: left + width,
  bottom: top + height,
});

describe('HUD layout', () => {
  const screens: [string, Box][] = [
    ['phone upright', box(382, 598)],
    ['small phone upright', box(352, 422)],
    ['phone on its side', box(844, 390, 64, 180, 180)],
    ['small phone on its side', box(640, 360, 64, 160, 160)],
    ['tablet', box(760, 763)],
    ['desktop', box(634, 475)],
  ];
  it.each(screens)('%s: text is at least 11 px and everything is on screen', (_n, b) => {
    const l = layoutFor(b);
    expect(l.k * 12).toBeGreaterThanOrEqual(11);
    expect(l.w * l.k).toBeCloseTo(b.w);
    expect(l.hudX).toBeGreaterThanOrEqual(0);
    // Clear of a button in the top right corner, and centred.
    expect(l.hudX + l.hudW).toBeLessThanOrEqual(l.w - l.top + 1e-6);
    expect(l.hudX + l.hudW / 2).toBeCloseTo(l.w / 2);
    expect(HUD_H).toBeLessThan(l.h / 3);
  });
  it('finds which buttons reach over the canvas', () => {
    const c = rect(0, 0, 844, 390);
    const full = rect(788, 12, 44, 44);
    const pad = rect(16, 210, 150, 150);
    const face = rect(678, 210, 150, 150);
    expect(boxFrom(c, [full, pad, face])).toMatchObject({ tr: 64, bl: 174, br: 174 });
    // Below the canvas, below the scoreboard, or hidden: not in the way.
    const upright = rect(4, 0, 382, 598);
    const off = [rect(4, 606, 190, 190), rect(334, 106, 44, 44), rect(0, 0, 0, 0)];
    expect(boxFrom(upright, off)).toMatchObject({ tr: 0, bl: 0, br: 0 });
  });
});

describe('damage trail', () => {
  it('holds after a hit, then drains to the new health', () => {
    const t = new Trail();
    t.update(1, 0.016, false);
    expect(t.update(0.6, 0.016, false)).toBe(1);
    expect(t.update(0.6, 0.3, false)).toBe(1);
    const draining = t.update(0.6, 0.3, false);
    expect(draining).toBeLessThan(1);
    expect(draining).toBeGreaterThan(0.6);
    for (let i = 0; i < 60; i++) t.update(0.6, 0.016, false);
    expect(t.value).toBe(0.6);
  });
  it('shows healing and a new bout at once', () => {
    const t = new Trail();
    for (let i = 0; i < 100; i++) t.update(0.1, 0.05, false);
    expect(t.update(1, 0.016, false)).toBe(1);
  });
  it('cuts instead of sliding with reduced motion', () => {
    const t = new Trail();
    t.update(0.5, 0.016, true);
    expect(t.value).toBe(1);
    expect(t.update(0.5, 0.6, true)).toBe(0.5);
  });
});

describe('combo pop', () => {
  it('swells on a longer combo, settles, and stays still with reduced motion', () => {
    const p = new Pop();
    expect(p.update(2, 0.01, false)).toBeGreaterThan(1.2);
    for (let i = 0; i < 30; i++) p.update(2, 0.016, false);
    expect(p.update(2, 0.016, false)).toBe(1);
    expect(new Pop().update(5, 0.01, true)).toBe(1);
  });
});

describe('VS entrance', () => {
  it('is gone, with the scoreboard in place, by the time the fight starts', () => {
    newFight(GABBY);
    let t = 0;
    while (G.scene === 'intro' && t < 5) {
      step(1 / 120);
      t += 1 / 120;
    }
    expect(t).toBeLessThan(1.9); // drawing it never stretches the intro
    expect(VS.hud).toBeLessThan(1.8);
    expect(vsShown(G.introT)).toBe(0);
    expect(hudShown(G.introT)).toBe(1);
  });
  it('is fully in place long enough to read the names', () => {
    expect(vsShown(0)).toBe(0);
    expect(vsShown(VS.in)).toBe(1);
    expect(vsShown(1.2)).toBe(1);
    expect(hudShown(1.2)).toBe(0);
  });
  it('gives you a title that grows with your record', () => {
    const titles = [0, 1, ROSTER.length].map(yourTitle);
    expect(new Set(titles).size).toBe(3);
  });
});

describe('results', () => {
  it('knows who is next', () => {
    expect(rivalAfter('gabby')?.id).toBe('leo');
    expect(rivalAfter('champ')).toBeNull();
    expect(rivalAfter('challenger')).toBeNull();
  });
  it('counts up from nothing and lands exactly on the number', () => {
    expect(countUp(0)).toBe(0);
    expect(countUp(0.4)).toBeGreaterThan(0.4);
    expect(countUp(5)).toBe(1);
  });
  it('picks a tip that fits the bout', () => {
    expect(lossTip({ downs: 1, combo: 1, hearts: 5 })).toMatch(/One more knockdown/);
    expect(lossTip({ downs: 0, combo: 1, hearts: 0 })).toMatch(/hearts/);
    expect(lossTip({ downs: 0, combo: 1, hearts: 5 })).toMatch(/Dodge first/);
  });
  it('names a venue for every rival', () => {
    for (const f of ROSTER) expect(VENUES[f.id]).toBeTruthy();
  });
});

describe('view setting', () => {
  let store: Map<string, string>;
  beforeEach(() => {
    store = new Map();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
      removeItem: (k: string) => store.delete(k),
    });
  });
  afterEach(() => vi.unstubAllGlobals());
  it('remembers 2D and leaves everything else alone', () => {
    store.set('kk:v1:settings', '{"name":"BOB"}');
    expect(savedView()).toBeNull();
    saveView('2d');
    expect(savedView()).toBe('2d');
    saveView('3d');
    expect(savedView()).toBeNull();
    expect(store.get('kk:v1:settings')).toBe('{"name":"BOB"}');
  });
  it('copes without storage', () => {
    vi.stubGlobal('localStorage', undefined);
    expect(savedView()).toBeNull();
    expect(() => saveView('2d')).not.toThrow();
  });
});

describe('on-screen buttons', () => {
  beforeEach(() => {
    newFight(GABBY);
    G.scene = 'fight';
  });
  const quiet = { stars: 0, winded: false, counter: false, down: false };
  it('are quiet at the start and outside a fight', () => {
    expect(padState()).toEqual(quiet);
    Object.assign(P, { stars: 3, winded: true, counterWin: 1 });
    G.scene = 'win';
    expect(padState()).toEqual(quiet);
  });
  it('show stars, a tired boxer and a counter chance', () => {
    Object.assign(P, { stars: 2, winded: true, counterWin: 0.5 });
    expect(padState()).toEqual({ stars: 2, winded: true, counter: true, down: false });
  });
  it('invite mashing, and nothing else, while you are down', () => {
    Object.assign(P, { winded: true, counterWin: 0.5 });
    G.playerDown = true;
    expect(padState()).toEqual({ ...quiet, down: true });
  });
  it('touch the page only when something changed', () => {
    const calls: string[] = [];
    const badge = { textContent: '' };
    const pad = {
      querySelector: () => badge,
      style: { setProperty: (k: string) => calls.push(k) },
      toggleAttribute: (k: string) => calls.push(k),
    };
    const sync = initPad(pad as unknown as HTMLElement);
    sync();
    const first = calls.length;
    sync();
    sync();
    expect(calls).toHaveLength(first);
    P.stars = 1;
    sync();
    expect(calls.length).toBeGreaterThan(first);
    expect(badge.textContent).toBe('1');
  });
  it('keep every action reachable', () => {
    const actions = [...html.matchAll(/data-a="(\w+)"/g)].map((m) => m[1]).sort();
    expect(actions).toEqual(['blk', 'dl', 'dr', 'pl', 'pr', 'star']);
  });
});
