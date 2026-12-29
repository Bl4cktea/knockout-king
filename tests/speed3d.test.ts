import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { PLAYER_LOOK } from '../src/fighters/boxer';
import { ROSTER } from '../src/fighters/champ';
import { venueFor } from '../src/render3d/arenas';
import { Boxer } from '../src/render3d/boxer';
import { Pacer } from '../src/render3d/pacer';
import { Governor, QUALITY, startLevel } from '../src/render3d/quality';
import type { Quality } from '../src/render3d/quality';
import { warmUp } from '../src/render3d/warm';

beforeAll(() => {
  vi.stubGlobal('document', {
    createElement: () => ({ width: 0, height: 0, getContext: () => null }),
  });
});
afterAll(() => vi.unstubAllGlobals());

const visit = (root: THREE.Object3D, f: (m: THREE.Mesh, triangles: number) => void): void =>
  root.traverseVisible((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const g = o.geometry as THREE.BufferGeometry;
    const n = (g.index ?? g.getAttribute('position')).count / 3;
    f(o, n * (o instanceof THREE.InstancedMesh ? o.count : 1));
  });

/** What one fight picture costs as the fight camera sees it on an upright phone, or a wide one. */
function cost(id: string, q: Quality, aspect: number): { triangles: number; calls: number } {
  const look = ROSTER.find((f) => f.id === id)?.look ?? PLAYER_LOOK;
  const scene = new THREE.Scene();
  const arena = venueFor(id)(q);
  arena.frontRopes.visible = false;
  const you = new Boxer(PLAYER_LOOK, 'player', q.detail);
  scene.add(arena.root, new Boxer(look, id, q.detail).root, you.root);
  const fov = (Math.atan(Math.tan(Math.PI / 8) * Math.max(1, 1 / aspect)) * 360) / Math.PI;
  const cam = new THREE.PerspectiveCamera(fov, aspect, 0.1, 80);
  cam.position.set(0, 4.55, 7.7);
  cam.lookAt(0, 2.35, 0);
  cam.updateMatrixWorld();
  scene.updateMatrixWorld(true);
  const view = new THREE.Frustum().setFromProjectionMatrix(
    new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse),
  );
  const out = { triangles: 0, calls: 0 };
  visit(scene, (m, n) => {
    const shadow = q.shadow > 0 && m.castShadow ? 1 : 0;
    const times = (!m.frustumCulled || view.intersectsObject(m) ? 1 : 0) + shadow;
    out.triangles += n * times;
    out.calls += times;
  });
  return out;
}

describe('drawing budget', () => {
  const LIMITS = [55_000, 95_000, 150_000];
  it.each([...ROSTER.map((f) => f.id), 'someone-else'])('%s fits every level', (id) => {
    QUALITY.forEach((q, level) => {
      const upright = cost(id, q, 0.66);
      expect(upright.triangles).toBeLessThanOrEqual(LIMITS[level] as number);
      expect(upright.calls).toBeLessThanOrEqual(70);
    });
  });
  it('leaves the crowd out of the shadows', () => {
    const { root } = venueFor('champ')(QUALITY[2]);
    visit(root, (m) => {
      if (m instanceof THREE.InstancedMesh) expect(m.castShadow).toBe(false);
    });
  });
  it('sends people home at once when a bout gets too heavy', () => {
    const a = venueFor('champ')(QUALITY[2]);
    const people = (): number => {
      let n = 0;
      visit(a.root, (m) => {
        if (m instanceof THREE.InstancedMesh && m.geometry.hasAttribute('shirt')) n += m.count;
      });
      return n;
    };
    const all = people();
    a.lighten(0.5);
    expect(people()).toBeLessThan(all * 0.6);
    a.lighten(1);
    expect(people()).toBe(all);
  });
});

describe('the hidden warm-up drawing', () => {
  it('leaves banners, signs and people with their full count and bounds', () => {
    const scene = new THREE.Scene();
    const { root } = venueFor('champ')(QUALITY[2]);
    scene.add(root);
    const many: { m: THREE.InstancedMesh; count: number }[] = [];
    visit(root, (m) => {
      if (m instanceof THREE.InstancedMesh) many.push({ m, count: m.count });
    });
    const renderer = {
      setViewport: () => undefined,
      // like the real one, which keeps the bounds it finds on first use
      render: () =>
        many.forEach(({ m }) => {
          if (!m.boundingSphere) m.computeBoundingSphere();
        }),
    } as unknown as THREE.WebGLRenderer;
    warmUp(renderer, scene, new THREE.PerspectiveCamera(), { w: 1, h: 1 });
    const at = new THREE.Matrix4();
    const p = new THREE.Vector3();
    for (const { m, count } of many) {
      expect(m.count).toBe(count);
      for (let i = 0; i < count; i++) {
        m.getMatrixAt(i, at);
        p.setFromMatrixPosition(at);
        expect(m.boundingSphere?.distanceToPoint(p)).toBeLessThan(1);
      }
    }
  });
});

describe('a boxer drawn as one piece', () => {
  const corners = (b: Boxer): number => {
    let bad = 0;
    b.root.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const bone = (o.geometry as THREE.BufferGeometry).getAttribute('bone');
      for (let i = 0; i < (bone?.count ?? 0); i++) if (bone.getX(i) >= 18) bad++;
    });
    return bad;
  };
  it('takes few draw calls, and one for its shadow, whatever it wears', () => {
    const look = { ...PLAYER_LOOK, face: { ...PLAYER_LOOK.face, extras: 31 } };
    for (const id of [...ROSTER.map((f) => f.id), 'player']) {
      const b = new Boxer(look, id);
      let calls = 0;
      let shadows = 0;
      visit(b.root, (m) => {
        calls++;
        if (m.castShadow) shadows++;
      });
      expect(calls).toBeLessThanOrEqual(8);
      expect(shadows).toBe(1);
      expect(corners(b)).toBe(0);
    }
  });
  it('keeps every piece where its pivot is', () => {
    const b = new Boxer(PLAYER_LOOK, 'player');
    b.root.position.set(1, 2, 3);
    b.root.updateMatrixWorld(true);
    let rig: Float32Array | undefined;
    b.root.traverse((o) => {
      if (!(o instanceof THREE.Mesh) || !o.castShadow) return;
      const s = { uniforms: {} as Record<string, { value: Float32Array }>, vertexShader: '' };
      (o.material as THREE.Material).onBeforeCompile(s as never, null as never);
      rig = s.uniforms.uBones?.value;
    });
    // the first pivot is the torso
    expect([...(rig ?? [])].slice(0, 16)).toEqual(
      b.torso.matrixWorld.elements.map((v) => Math.fround(v)),
    );
  });
  it('uses the paint for moving pieces on nothing else, belt and gloves included', () => {
    for (const id of [...ROSTER.map((f) => f.id), 'player'])
      new Boxer(PLAYER_LOOK, id).root.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        const rigged = (o.material as THREE.Material).customProgramCacheKey().startsWith('rig');
        expect((o.geometry as THREE.BufferGeometry).hasAttribute('bone')).toBe(rigged);
      });
  });
  it('is freed completely', () => {
    const b = new Boxer(PLAYER_LOOK, 'champ', 0.5, 0.5);
    const left = new Set<unknown>();
    b.root.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const line = !o.castShadow && (o.material as THREE.Material).side === THREE.BackSide;
      for (const x of [o.geometry, line ? null : o.material, o.customDepthMaterial]) {
        if (!x) continue;
        left.add(x);
        (x as THREE.EventDispatcher<{ dispose: object }>).addEventListener('dispose', () =>
          left.delete(x),
        );
      }
    });
    expect(left.size).toBeGreaterThan(0);
    b.dispose();
    expect(left.size).toBe(0);
  });
});

describe('quality choices', () => {
  const feed = (g: Governor, fps: number, seconds: number): void => {
    for (let t = 0; t < seconds; t += 1 / fps) g.sample(1 / fps);
  };
  it('counts long frames once several come in a row', () => {
    const g = new Governor(2);
    feed(g, 3, 25);
    expect(g.level).toBe(0);
    expect(g.tooSlow).toBe(true);
  });
  it('shrugs off a single long frame', () => {
    const g = new Governor(2);
    for (let i = 0; i < 10; i++) {
      feed(g, 60, 1);
      g.sample(0.8);
    }
    expect(g.level).toBe(2);
  });
  it('drops two steps at once when far too slow, and cuts pixels before giving up', () => {
    const g = new Governor(2);
    feed(g, 15, 3.3);
    expect(g.level).toBe(0);
    expect(g.scale).toBe(1);
    const mild = new Governor(0);
    feed(mild, 35, 20);
    expect(mild.scale).toBeLessThan(1);
    expect(mild.tooSlow).toBe(false);
  });
  it('does not judge while things load', () => {
    const g = new Governor(2);
    for (let i = 0; i < 20; i++) {
      feed(g, 20, 1);
      g.settle();
    }
    expect(g.level).toBe(2);
  });
  it('starts phones in the middle unless they are clearly weak or strong', () => {
    const phone = { cores: 8, touch: true };
    expect(startLevel({ ...phone, memory: 4, gpu: 'Mali-G57' })).toBe(1);
    expect(startLevel({ ...phone, memory: 8, gpu: 'Adreno (TM) 740' })).toBe(2);
    expect(startLevel({ ...phone, memory: 4, gpu: 'Adreno (TM) 506' })).toBe(0);
    expect(startLevel({ ...phone, memory: 2 })).toBe(0);
    expect(startLevel({ cores: 4, touch: true, gpu: 'Apple GPU' })).toBe(2);
    expect(startLevel({ cores: 8, touch: false })).toBe(2);
    expect(startLevel({ cores: 4, touch: false })).toBe(1);
  });
});

describe('which frames are drawn', () => {
  const count = (p: Pacer, hz: number, seconds: number, paused = false): number => {
    let n = 0;
    for (let i = 0; i < hz * seconds; i++) if (p.next(1 / hz, paused) > 0) n++;
    return n;
  };
  it('draws every frame of a live bout at 60 and 90 Hz', () => {
    expect(count(new Pacer(null, true), 60, 2)).toBe(120);
    expect(count(new Pacer(null, true), 90, 2)).toBe(180);
  });
  it('halves 120 Hz on phones only, losing no time', () => {
    const p = new Pacer(null, true);
    count(p, 120, 2);
    expect(count(p, 120, 2)).toBeCloseTo(120, -1);
    expect(count(new Pacer(null, false), 120, 2)).toBe(240);
    let shown = 0;
    for (let i = 0; i < 240; i++) shown += p.next(1 / 120, false);
    expect(shown).toBeCloseTo(2, 1);
  });
  it('all but stops while paused, and picks up at once', () => {
    const p = new Pacer(null, true);
    count(p, 60, 1);
    expect(count(p, 60, 2, true)).toBeLessThanOrEqual(10);
    expect(p.next(1 / 60, false)).toBeGreaterThan(0);
  });
  it('stops while out of sight, except to repair a wiped canvas', () => {
    const p = new Pacer(null, false);
    count(p, 60, 1);
    p.see(false);
    expect(count(p, 60, 1)).toBe(0);
    p.wake();
    expect(count(p, 60, 1)).toBe(1);
    p.see(true);
    expect(count(p, 60, 1)).toBe(60);
  });
});
