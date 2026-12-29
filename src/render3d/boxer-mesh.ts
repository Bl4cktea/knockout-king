import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { part } from './toon';

/** One ring of a lofted shape: height, half-width, half-depth, then how far it is shifted forward. */
export type Row = readonly [y: number, w: number, d: number, z?: number];

/** Smooth curve through four values, passing b at 0 and c at 1. */
const curve = (a: number, b: number, c: number, d: number, t: number): number =>
  b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));

let detail = 1;
/** Build shapes with `k` times the usual number of segments, for boxers seen from across the ring. */
export function withDetail<T>(k: number, make: () => T): T {
  const old = detail;
  detail = k;
  try {
    return make();
  } finally {
    detail = old;
  }
}
/** A segment count at the current level of detail. */
export const seg = (n: number, least = 3): number =>
  detail === 1 ? n : Math.max(Math.min(n, least), Math.round(n * detail));

/** Ring `i + t` of a loft, interpolated. */
function ring(rows: readonly Row[], i: number, t: number): [number, number, number, number] {
  const row = (k: number): Row => rows[Math.max(0, Math.min(rows.length - 1, k))] as Row;
  const [a, b, c, d] = [row(i - 1), row(i), row(i + 1), row(i + 2)];
  const v = (k: number): number => curve(a[k] ?? 0, b[k] ?? 0, c[k] ?? 0, d[k] ?? 0, t);
  return [b[0] + (c[0] - b[0]) * t, Math.max(0, v(1)), Math.max(0, v(2)), v(3)];
}

/** Half-width, half-depth and shift of a loft at a height. Rows must run upwards. */
export function section(rows: readonly Row[], y: number): { w: number; d: number; z: number } {
  let i = 0;
  while (i < rows.length - 2 && (rows[i + 1] as Row)[0] < y) i++;
  const [y0, y1] = [(rows[i] as Row)[0], (rows[i + 1] as Row)[0]];
  const [, w, d, z] = ring(rows, i, Math.max(0, Math.min(1, (y - y0) / (y1 - y0))));
  return { w, d, z };
}

/**
 * A smooth skin over a stack of ovals, listed from the bottom up. `square` above 2 flattens the
 * sides, which reads as slabs of muscle. `arc` keeps only a strip between two angles, open-ended.
 */
export function loft(
  rows: readonly Row[],
  sides = 24,
  steps = 3,
  square = 2,
  arc?: readonly [number, number],
): THREE.BufferGeometry {
  const pos: number[] = [];
  const index: number[] = [];
  const around = seg(sides, arc ? 4 : 10);
  steps = seg(steps, Math.min(steps, 2));
  const n = (rows.length - 1) * steps;
  for (let r = n; r >= 0; r--) {
    const i = Math.min(rows.length - 2, Math.floor(r / steps));
    const [y, w, d, z] = ring(rows, i, r / steps - i);
    for (let s = 0; s < around; s++) {
      const a = arc ? arc[0] + ((arc[1] - arc[0]) * s) / (around - 1) : (s / around) * Math.PI * 2;
      const [c, k] = [Math.cos(a), Math.sin(a)];
      pos.push(Math.sign(c) * Math.abs(c) ** (2 / square) * w, y);
      pos.push(z + Math.sign(k) * Math.abs(k) ** (2 / square) * d);
      if (r === 0 || (arc && s === around - 1)) continue;
      const o = (n - r) * around;
      const e = (s + 1) % around;
      index.push(o + s, o + e, o + around + s, o + e, o + around + e, o + around + s);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

const paints = new Map<string, THREE.MeshBasicMaterial>();
/** Colour for a piece that will be baked. Only its colour is used; it is never drawn with. */
export function paint(color: string): THREE.MeshBasicMaterial {
  let m = paints.get(color);
  if (!m) {
    if (paints.size > 200) paints.clear();
    m = new THREE.MeshBasicMaterial({ color });
    paints.set(color, m);
  }
  return m;
}

/** An oval lump, the workhorse of muscles and hair. */
export function lump(
  parent: THREE.Object3D,
  color: string,
  at: readonly [number, number, number],
  size: readonly [number, number, number],
  outline = true,
): THREE.Mesh {
  const reach = Math.max(...size);
  const big = reach > 0.2;
  // Only the largest shapes need every segment to look round.
  const k = reach > 0.5 ? 1 : 0.8;
  const [w, h] = detail === 1 ? [big ? 20 : 12, big ? 14 : 8] : big ? [18 * k, 12 * k] : [10, 7];
  const g = new THREE.SphereGeometry(1, seg(Math.round(w), 6), seg(Math.round(h), 4));
  return part(g.scale(...size), paint(color), parent, ...at, outline);
}

/** A tube through the given points: creases, laces, straps and locks of hair. */
export function cord(
  parent: THREE.Object3D,
  color: string,
  r: number,
  pts: readonly (readonly [number, number, number])[],
  outline = false,
): THREE.Mesh {
  const path = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
  const g = new THREE.TubeGeometry(
    path,
    pts.length > 2 ? seg(10, 5) : 1,
    r,
    outline ? seg(8, 5) : seg(5),
  );
  return part(g, paint(color), parent, 0, 0, 0, outline);
}

const isInk = (o: THREE.Object3D): boolean =>
  o instanceof THREE.Mesh && (o.material as THREE.Material).side === THREE.BackSide;

/** Weld a tree of painted parts into one shape with colours stored per corner, and its outline. */
export function fuse(tree: THREE.Object3D): {
  solid: THREE.BufferGeometry;
  hull: THREE.BufferGeometry | null;
} {
  tree.updateMatrixWorld(true);
  const solid: THREE.BufferGeometry[] = [];
  const hull: THREE.BufferGeometry[] = [];
  tree.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || isInk(o)) return;
    const src = o.geometry as THREE.BufferGeometry;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', src.getAttribute('position').clone());
    g.setAttribute('normal', src.getAttribute('normal').clone());
    const count = src.getAttribute('position').count;
    g.setIndex(src.index ?? Array.from({ length: count }, (_, i) => i));
    g.applyMatrix4(o.matrixWorld);
    if (o.children.some(isInk)) hull.push(g.clone());
    const c = (o.material as THREE.MeshBasicMaterial).color;
    const own = src.getAttribute('color') as THREE.BufferAttribute | undefined;
    const col = own ? own.clone() : new THREE.BufferAttribute(new Float32Array(count * 3), 3);
    if (!own) for (let i = 0; i < count; i++) col.setXYZ(i, c.r, c.g, c.b);
    g.setAttribute('color', col);
    solid.push(g);
  });
  return {
    solid: mergeGeometries(solid),
    hull: hull.length ? mergeGeometries(hull) : null,
  };
}

/** A tree of painted parts as one mesh, plus one for its outline when `ink` is set. */
export function bake(
  tree: THREE.Object3D,
  mat: THREE.Material,
  parent: THREE.Object3D,
  ink = true,
): THREE.Mesh {
  const { solid, hull } = fuse(tree);
  const mesh = part(solid, mat, parent, 0, 0, 0, ink && !!hull);
  mesh.castShadow = false; // too small to matter, or already part of a rig's shadow
  const line = mesh.children[0];
  if (line instanceof THREE.Mesh && hull) line.geometry = hull;
  return mesh;
}
