import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { ROSTER } from '../src/fighters/champ';
import { venueFor } from '../src/render3d/arenas';
import { bowlSeats, inQuietZone, squareSeats } from '../src/render3d/arenas/crowd';
import { buildFlashes } from '../src/render3d/arenas/effects';
import { Cannon } from '../src/render3d/arenas/venue';
import { QUALITY } from '../src/render3d/quality';
import { settings } from '../src/settings';

// Pictures need a browser; a canvas without a drawing context is enough to build the venues.
beforeAll(() => {
  vi.stubGlobal('document', {
    createElement: () => ({ width: 0, height: 0, getContext: () => null }),
  });
});
afterAll(() => vi.unstubAllGlobals());
afterEach(() => (settings.reduceMotion = null));

const IDS = ['gabby', 'leo', 'ivan', 'champ', 'someone-else'];
const drawn = (root: THREE.Object3D): THREE.Object3D[] => {
  const out: THREE.Object3D[] = [];
  root.traverseVisible((o) => {
    if (o instanceof THREE.Mesh || o instanceof THREE.Points || o instanceof THREE.Sprite)
      out.push(o);
  });
  return out;
};
const people = (root: THREE.Object3D): number =>
  drawn(root)
    .filter((o): o is THREE.InstancedMesh => o instanceof THREE.InstancedMesh)
    .filter((o) => o.geometry.hasAttribute('shirt'))
    .reduce((n, o) => n + o.count, 0);

describe('venues', () => {
  it('gives every rival their own venue under a distinct name, and challengers the classic hall', () => {
    const names = [...ROSTER.map((f) => f.id), 'someone-else'].map((id) => venueFor(id).name);
    expect(new Set(names).size).toBe(ROSTER.length + 1);
    expect(names.every(Boolean)).toBe(true);
    expect(venueFor('another')).toBe(venueFor('someone-else'));
  });
  it.each(IDS)('%s stays inside the draw budget, even with everything showing', (id) => {
    for (const q of QUALITY) {
      const a = venueFor(id)(q);
      a.update(1, 1, 10);
      const shadows = q.shadow ? drawn(a.root).filter((o) => o.castShadow).length : 0;
      expect(drawn(a.root).length + shadows).toBeLessThanOrEqual(90);
      a.dispose();
    }
  });
  it.each(IDS)('%s draws a smaller crowd and no shadows at the lightest level', (id) => {
    const low = venueFor(id)(QUALITY[0]);
    const high = venueFor(id)(QUALITY[2]);
    expect(people(low.root)).toBeLessThan(people(high.root));
    const casts = (root: THREE.Object3D): boolean => {
      let on = false;
      root.traverse((o) => (on ||= o instanceof THREE.DirectionalLight && o.castShadow));
      return on;
    };
    expect(casts(low.root)).toBe(false);
    expect(casts(high.root)).toBe(true);
  });
  it.each(IDS)('%s frees every geometry and material', (id) => {
    const a = venueFor(id)(QUALITY[2]);
    const left = new Set<unknown>();
    const track = (x: THREE.BufferGeometry | THREE.Material): void => {
      left.add(x);
      (x as THREE.EventDispatcher<{ dispose: object }>).addEventListener('dispose', () =>
        left.delete(x),
      );
    };
    a.root.traverse((o) => {
      if (!(o instanceof THREE.Mesh || o instanceof THREE.Points)) return;
      track(o.geometry as THREE.BufferGeometry);
      const m = o.material as THREE.MeshBasicMaterial;
      // plain inside-out materials are comic outlines; the main one is shared with the boxers
      if (m.side !== THREE.BackSide || m.map) track(m);
    });
    a.dispose();
    expect(left.size).toBe(0);
  });
  it('holds everything but a slow crowd still when motion is reduced', () => {
    settings.reduceMotion = true;
    for (const id of IDS) {
      const a = venueFor(id)(QUALITY[2]);
      const snap = (): number[] => {
        const out: number[] = [];
        a.root.updateMatrixWorld(true);
        a.root.traverse((o) => {
          out.push(...o.matrixWorld.elements);
          if (o instanceof THREE.InstancedMesh) out.push(...o.instanceMatrix.array);
        });
        return out;
      };
      a.update(1, 0, 0);
      const before = snap();
      a.update(3.3, 0, 0);
      expect(snap()).toEqual(before);
      a.dispose();
    }
  });
});

describe('crowd seats', () => {
  it('keeps everyone outside the ring', () => {
    const seats = [
      ...bowlSeats(7, { r: 10, gap: 1.5, rise: 0.8, width: 1.15 }),
      ...squareSeats(4, { r: 8.6, gap: 1.2, rise: 0.3, width: 1.2, fill: 1 }),
    ];
    for (const s of seats) expect(Math.max(Math.abs(s.x), Math.abs(s.z - 1))).toBeGreaterThan(6.8);
  });
  it('marks the area behind the rival, where warnings show, as quiet', () => {
    expect(inQuietZone(0, -9)).toBe(true);
    expect(inQuietZone(4, -9)).toBe(true);
    expect(inQuietZone(9, -9)).toBe(false);
    expect(inQuietZone(0, 11)).toBe(false);
  });
  it('fires at most three camera flashes a second, none behind the rival', () => {
    const root = new THREE.Group();
    const f = buildFlashes(root, bowlSeats(7, { r: 10, gap: 1.5, rise: 0.8, width: 1.15 }));
    const pos = f.pts.geometry.getAttribute('position');
    expect(pos.count / 8).toBeLessThanOrEqual(3);
    for (let i = 0; i < pos.count; i++)
      expect(inQuietZone(pos.getX(i) / 0.97, pos.getZ(i) / 0.97)).toBe(false);
  });
});

describe('confetti cannon', () => {
  it('fires once when the roar starts and again only after a pause', () => {
    const c = new Cannon();
    expect(c.update(1, 0)).toBeLessThan(0);
    expect(c.update(2, 0.4)).toBeLessThan(0); // a perfect dodge is not enough
    expect(c.update(3, 0.9)).toBe(3);
    expect(c.update(5, 1)).toBe(3);
    expect(c.update(9.5, 1)).toBe(9.5);
  });
  it('is ready again for the next knockdown', () => {
    const c = new Cannon();
    c.update(3, 0.9);
    c.update(4, 0.1);
    expect(c.update(5, 0.9)).toBe(5);
  });
});
