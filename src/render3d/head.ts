import * as THREE from 'three';
import { at } from '../util/math';

export { buildHair } from './boxer-hair';

/** Same curve values as the 2D head outlines (src/face/draw.ts), so each head shape carries over. */
const SHAPES: readonly (readonly [number, number, number, number, number])[] = [
  [62, 70, 66, 63, 38],
  [66, 72, 70, 72, 56],
  [68, 78, 76, 68, 46],
  [54, 62, 58, 56, 32],
];

/** Half the head's width in world units. */
export const headWidth = (shape: number): number => at(SHAPES, shape)[2] / 100;

const bezier = (a: number, b: number, c: number, d: number, t: number): number => {
  const u = 1 - t;
  return u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d;
};

const SEG = 40;
const NAPE_Y = 22;

/** The outline from crown to chin, in head space (100 = 1 world unit, y down). */
function outline(shape: number): { hw: number; y: number }[] {
  const [t, m, w, j, c] = at(SHAPES, shape);
  const rows: { hw: number; y: number }[] = [];
  for (let i = 0; i <= 14; i++)
    rows.push({ hw: bezier(0, t, m, w, i / 14), y: bezier(-91, -91, -35, 12, i / 14) });
  for (let i = 1; i <= 14; i++)
    rows.push({ hw: bezier(w, j, c, 0, i / 14), y: bezier(12, 62, 91, 91, i / 14) });
  return rows;
}

/** Half the head's width, in world units, at a height above its centre. */
export function widthAt(shape: number, height: number): number {
  const row = outline(shape).find((r) => r.y >= -height * 100);
  return (row?.hw ?? 0) / 100;
}

/**
 * A head whose silhouette is the 2D outline. Three material groups: the front half, which takes the
 * drawn face as a flat projection, then the hair at the back, then the skin of the nape.
 */
export function headGeometry(shape: number): THREE.BufferGeometry {
  const rows = outline(shape);
  const pos: number[] = [];
  const uv: number[] = [];
  const front: number[] = [];
  const hair: number[] = [];
  const nape: number[] = [];
  rows.forEach(({ hw, y }, r) => {
    for (let s = 0; s < SEG; s++) {
      const a = (s / SEG) * Math.PI * 2;
      const x = Math.cos(a) * hw;
      pos.push(x / 100, -y / 100, (Math.sin(a) * hw * 0.92) / 100);
      // Slightly inset, so the drawn outline never reaches the seam.
      uv.push((x * 0.94) / 160 + 0.5, 0.5 - (y * 0.96) / 190);
      if (r === rows.length - 1) continue;
      const n = (s + 1) % SEG;
      const i = r * SEG;
      const quad = [i + s, i + n, i + SEG + s, i + n, i + SEG + n, i + SEG + s];
      (s < SEG / 2 ? front : y > NAPE_Y ? nape : hair).push(...quad);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex([...front, ...hair, ...nape]);
  g.addGroup(0, front.length, 0);
  g.addGroup(front.length, hair.length, 1);
  g.addGroup(front.length + hair.length, nape.length, 2);
  g.computeVertexNormals();
  return g;
}

const tables = new Map<number, { hw: number; y: number }[]>();
/** Half the outline's width at a height, both in head space. */
function halfWidth(shape: number, y: number): number {
  let rows = tables.get(shape);
  if (!rows) tables.set(shape, (rows = outline(shape)));
  for (let i = 1; i < rows.length; i++) {
    const [a, b] = [rows[i - 1], rows[i]];
    if (a && b && y <= b.y) return a.hw + ((b.hw - a.hw) * (y - a.y)) / (b.y - a.y || 1);
  }
  return 0;
}

/**
 * A point on the head, `off` world units above the skin. `a` goes round it (0 is its left ear, a
 * quarter turn the nose, minus a quarter turn the nape) and `y` is in head space, down being plus.
 */
export function onHead(shape: number, a: number, y: number, off = 0): THREE.Vector3 {
  const hw = halfWidth(shape, Math.max(-91, Math.min(91, y)));
  const p = new THREE.Vector3(Math.cos(a) * hw, -y, Math.sin(a) * hw * 0.92).divideScalar(100);
  const n = p.clone();
  n.y *= 0.65;
  return p.addScaledVector(n.normalize(), off);
}

/** World x and head-space height of something drawn at (x, y) in the 2D face. */
export const drawnAt = (shape: number, x: number, y: number, off = 0): THREE.Vector3 => {
  const hw = halfWidth(shape, y / 0.96) || 1;
  return onHead(shape, Math.acos(Math.max(-0.99, Math.min(0.99, x / 0.94 / hw))), y / 0.96, off);
};

function grid(rows: THREE.Vector3[][], wrap: boolean): THREE.BufferGeometry {
  const n = (rows[0] as THREE.Vector3[]).length;
  const index: number[] = [];
  for (let r = 0; r < rows.length - 1; r++)
    for (let s = 0; s < (wrap ? n : n - 1); s++) {
      const [i, e] = [r * n + s, r * n + ((s + 1) % n)];
      index.push(i, e, i + n, e, e + n, i + n);
    }
  const g = new THREE.BufferGeometry().setFromPoints(rows.flat());
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** A layer lying on the head between two lines round it: a cap of hair, a beard or a headband. */
export function shell(
  shape: number,
  off: number,
  bottom: (a: number) => number,
  top?: (a: number) => number,
): THREE.BufferGeometry {
  const N = 48;
  const ring = (k: number, o: number): THREE.Vector3[] =>
    Array.from({ length: N }, (_, s) => {
      const a = (s / N) * Math.PI * 2;
      const [y0, y1] = [top ? Math.min(top(a), bottom(a)) : -91, bottom(a)];
      return onHead(shape, a, y0 + (y1 - y0) * k, o);
    });
  const steps = top ? 3 : 9;
  const rows = Array.from({ length: steps + 1 }, (_, i) => ring(i / steps, off));
  // Tuck the edges into the skin, so the layer has a visible thickness.
  if (top) rows.unshift(ring(0, -0.02));
  rows.push(ring(1, -0.02));
  return grid(rows, true);
}

/** A raised patch covering an oval of the drawn face: a lens, an eyepatch or a goatee. */
export function patch(
  shape: number,
  x: number,
  y: number,
  rx: number,
  ry: number,
  off: number,
  square = 2,
): THREE.BufferGeometry {
  const N = 28;
  const rows = [0.02, 0.5, 0.9, 1, 1.02].map((r, i) =>
    Array.from({ length: N }, (_, s) => {
      const a = (s / N) * Math.PI * 2;
      const [c, k] = [Math.cos(a), Math.sin(a)];
      const dx = Math.sign(c) * Math.abs(c) ** (2 / square) * rx * r;
      const dy = Math.sign(k) * Math.abs(k) ** (2 / square) * ry * r;
      return drawnAt(shape, x + dx, y + dy, [off, off, off * 0.96, off * 0.8, -0.02][i]);
    }),
  );
  return grid(rows, true);
}
