import * as THREE from 'three';
import { at } from '../util/math';
import { part, toon } from './toon';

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

/** The part of each hairstyle that stands off the head. Bald and buzz cuts are painted on instead. */
export function buildHair(style: number, colour: string, shape: number): THREE.Group {
  const g = new THREE.Group();
  const mat = toon(colour);
  const w = headWidth(shape);
  const ball = (r: number, x: number, y: number, z: number): THREE.Mesh =>
    part(new THREE.SphereGeometry(r, 20, 14), mat, g, x, y, z);
  switch (style) {
    case 2: {
      const q = ball(0.4, 0.06, 0.84, 0.14);
      q.scale.set(1.15, 0.5, 1);
      q.rotation.z = -0.12;
      break;
    }
    case 3:
      for (let r = 0; r < 3; r++)
        for (let i = -2; i <= 2; i++) {
          const y = 0.92 - Math.abs(i) * 0.1 - r * 0.08;
          const s = part(
            new THREE.ConeGeometry(0.17, 0.62, 10),
            mat,
            g,
            i * 0.23,
            y,
            0.22 - r * 0.28,
          );
          s.rotation.set(0.1 - 0.25 * r, 0, -i * 0.24);
        }
      break;
    case 4:
      for (let i = 0; i < 6; i++) {
        const a = -0.5 + i * 0.42;
        const s = part(new THREE.ConeGeometry(0.16, 0.55, 8), mat, g);
        s.scale.x = 0.6;
        s.position.set(0, Math.cos(a) * 1.02, -Math.sin(a) * 0.8);
        s.rotation.x = -a;
      }
      break;
    case 5: {
      const a = ball(0.92, 0, 0.62, -0.2);
      a.scale.set(1.02, 0.86, 0.86);
      break;
    }
    case 6: {
      const top = ball(0.74, 0, 0.3, -0.12);
      top.scale.set((w + 0.12) / 0.74, 0.95, 0.9);
      const fall = part(new THREE.CapsuleGeometry(0.42, 0.75, 6, 18), mat, g, 0, -0.45, -0.42);
      fall.scale.set((w + 0.12) / 0.42, 1, 0.75);
      break;
    }
    case 7:
      ball(0.26, 0, 1.04, -0.12);
      break;
    case 8: {
      const flat = part(
        new THREE.CylinderGeometry(w * 0.98, w * 0.86, 0.42, 28),
        mat,
        g,
        0,
        0.82,
        0,
      );
      flat.scale.z = 0.88;
      break;
    }
    case 9:
      for (let i = 0; i < 22; i++) {
        // Even spread over the crown (golden angle), leaving the forehead clear.
        const k = i / 21;
        const a = i * 2.4;
        const r = Math.sqrt(k) * (w - 0.02);
        const z = Math.sin(a) * r * 0.9;
        ball(0.2, Math.cos(a) * r, 0.92 - k * 0.42 + (z > 0.25 ? 0.12 : 0), Math.min(z, 0.42));
      }
      break;
  }
  return g;
}
