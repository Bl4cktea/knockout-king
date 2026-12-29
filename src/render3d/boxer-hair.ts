import * as THREE from 'three';
import { shade } from '../util/color';
import { headWidth, onHead, shell } from './head';
import { cord, loft, lump, paint, seg } from './boxer-mesh';
import { part } from './toon';

const UP = new THREE.Vector3(0, 1, 0);
const BACK = -Math.PI / 2;
const smooth = (v: number): number => {
  const t = Math.max(0, Math.min(1, v));
  return t * t * (3 - 2 * t);
};

/** Style 4 is shaved at the sides, like the drawing. */
const MOHAWK = 4;

/** Where the hair ends, all the way round: forehead, temples, over the ears, then the nape. */
const hairline =
  (front: number, temple: number, nape: number) =>
  (a: number): number => {
    const s = Math.sin(a);
    if (s >= 0) return temple + (front - temple) * s ** 0.8;
    // Rounded at the nape, tapering up behind the ears.
    return temple + 6 + (nape - temple - 6) * smooth(-s / 0.55) + 5 * Math.abs(s) ** 9;
  };

/** Hair lying close to the head, from forehead to nape. */
export function buildScalp(g: THREE.Object3D, style: number, colour: string, shape: number): void {
  if (style === 0 || style === MOHAWK) return;
  const [off, nape] = style === 1 ? [0.022, 30] : style === 8 ? [0.035, 34] : [0.055, 42];
  part(shell(shape, off, hairline(-64, -30, nape)), paint(colour), g);
  if (style === 1 || style === 8) {
    // A faded neckline below short hair.
    const fade = shell(shape, 0.012, (a) => (Math.sin(a) < -0.45 ? nape + 13 : -40));
    part(fade, paint(shade(colour, 0.22)), g, 0, 0, 0, false);
  }
}

/** The part of each hairstyle that stands off the head. Bald and buzz cuts have none. */
export function buildHair(style: number, colour: string, shape: number): THREE.Group {
  const g = new THREE.Group();
  const w = headWidth(shape);
  const dark = shade(colour, -0.22);
  const light = shade(colour, 0.12);

  /** A cone growing out of the head, bent towards `lean`. */
  const spike = (a: number, y: number, len: number, r: number, lean: THREE.Vector3): THREE.Mesh => {
    const p = onHead(shape, a, y, -0.06);
    const dir = p.clone().normalize().add(lean).normalize();
    const cone = new THREE.ConeGeometry(r, len, seg(10, 6)).translate(0, len / 2, 0);
    const m = part(cone, paint(colour), g, p.x, p.y, p.z);
    m.quaternion.setFromUnitVectors(UP, dir);
    return m;
  };

  switch (style) {
    case 2: {
      // A pompadour swept up from the forehead, and a neat parting behind it.
      const top = part(
        loft(
          [
            [-0.2, 0.44, 0.38, 0.02],
            [0.02, 0.5, 0.46, 0.05],
            [0.2, 0.46, 0.4, 0.12],
            [0.34, 0.3, 0.24, 0.2],
            [0.4, 0.0005, 0.0005, 0.24],
          ],
          22,
        ),
        paint(colour),
        g,
        0.02,
        0.84,
        0.14,
      );
      top.rotation.z = -0.1;
      lump(g, colour, [0.2, 1.12, 0.46], [0.24, 0.17, 0.18]);
      lump(g, colour, [-0.16, 1.04, 0.48], [0.24, 0.15, 0.16]);
      for (const x of [-0.2, 0.02, 0.24])
        cord(g, dark, 0.018, [
          [x, 0.98, 0.61],
          [x * 1.05, 1.22, 0.4],
          [x * 0.95, 1.12, -0.05],
          [x * 0.8, 0.86, -0.42],
        ]);
      break;
    }
    case 3: {
      const crown = [
        [-91, 1, 0.5, 0.19],
        [-80, 6, 0.56, 0.18],
        [-62, 9, 0.44, 0.16],
      ] as const;
      crown.forEach(([y, n, len, r], k) => {
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2 + (k === 2 ? Math.PI / 2 : 0.52);
          if (k === 2 && Math.sin(a) > 0.35) continue; // keep the forehead clear
          spike(a, y, len, r, new THREE.Vector3(0, 0.45, 0));
        }
      });
      // Down the back they overlap like feathers.
      for (const [y, len, xs] of [
        [-24, 0.5, [-0.95, -0.32, 0.32, 0.95]],
        [-4, 0.5, [-0.66, 0, 0.66]],
        [18, 0.42, [-0.85, -0.3, 0.3, 0.85]],
      ] as const)
        for (const x of xs) spike(BACK + x, y, len, 0.19, new THREE.Vector3(0, -1.5, 0));
      break;
    }
    case MOHAWK: {
      const pts: [number, number, number][] = [];
      for (let i = 0; i < 9; i++) {
        // From the forehead over the crown and down to the nape.
        const front = i < 2;
        const y = front ? -66 - i * 16 : -91 + (i - 2) ** 2 * 2.9;
        const a = front ? -BACK : BACK;
        const len = 0.56 - Math.abs(i - 2.5) * 0.055;
        const m = spike(a, y, len, 0.2, new THREE.Vector3(0, 0.25, 0));
        m.scale.x = 0.5;
        const p = onHead(shape, a, y, 0);
        pts.push([0, p.y, p.z]);
      }
      cord(g, dark, 0.1, pts, true);
      break;
    }
    case 5: {
      lump(g, colour, [0, 0.62, -0.2], [0.96, 0.8, 0.8]);
      for (let i = 0; i < 26; i++) {
        // Evenly spread tufts, so the edge is cloudy instead of a perfect circle.
        const y = 1 - (i / 25) * 1.7;
        const r = Math.sqrt(1 - y * y);
        const [x, z] = [Math.cos(i * 2.4) * r, Math.sin(i * 2.4) * r];
        if (z > 0.35 && y < 0.45) continue;
        lump(g, colour, [x * 0.76, 0.64 + y * 0.6, -0.2 + z * 0.62], [0.3, 0.28, 0.28]);
      }
      // Tufts over the ears and down to the collar, so the cloud has no flat edge.
      for (const [y, n, r] of [
        [2, 6, 0.27],
        [34, 5, 0.21],
      ] as const)
        for (let i = 0; i < n; i++) {
          const p = onHead(shape, -0.35 - (i / (n - 1)) * (Math.PI - 0.7), y, 0.02);
          lump(g, colour, [p.x, p.y, p.z], [r, r, r]);
        }
      break;
    }
    case 6: {
      const W = w + 0.1;
      part(
        loft(
          [
            [-1.34, W * 0.5, 0.1, -0.52],
            [-1.18, W * 0.86, 0.22, -0.48],
            [-0.7, W * 1.02, 0.32, -0.42],
            [-0.1, W, 0.42, -0.28],
            [0.4, W * 0.96, 0.56, -0.14],
            [0.8, W * 0.62, 0.46, -0.06],
            [1.02, 0.0005, 0.0005, -0.02],
          ],
          30,
          3,
          2.3,
        ),
        paint(colour),
        g,
      );
      for (const x of [-0.5, -0.25, 0, 0.25, 0.5])
        cord(g, dark, 0.022, [
          [x * 0.5, 0.86, -0.42],
          [x * 1.05, 0.3, -0.69 + x * x * 0.4],
          [x * 1.15, -0.4, -0.74 + x * x * 0.5],
          [x * 0.95, -1.1, -0.71 + x * x * 0.35],
        ]);
      for (const s of [-1, 1]) {
        const lock = lump(g, colour, [s * W * 0.97, -0.3, 0.06], [0.13, 0.62, 0.17]);
        lock.rotation.z = s * 0.06;
      }
      break;
    }
    case 7: {
      lump(g, colour, [0, 1.12, -0.18], [0.3, 0.27, 0.29]);
      const tie = part(
        new THREE.TorusGeometry(0.17, 0.05, seg(8, 5), seg(18, 8)),
        paint('#ffd23f'),
        g,
      );
      tie.position.set(0, 0.9, -0.14);
      tie.rotation.x = Math.PI / 2 - 0.15;
      cord(g, dark, 0.02, [
        [-0.24, 1.06, -0.32],
        [0, 1.22, -0.42],
        [0.24, 1.08, -0.3],
      ]);
      for (const a of [0.3, 0.9, 1.57, 2.24, 2.84]) {
        // Hair pulled tight towards the bun, seen from behind.
        const p = onHead(shape, -a, 8, 0.07);
        const q = onHead(shape, -a, -50, 0.07);
        cord(g, dark, 0.016, [
          [p.x, p.y, p.z],
          [q.x, q.y, q.z],
          [q.x * 0.3, 0.92, q.z * 0.3 - 0.1],
        ]);
      }
      break;
    }
    case 8: {
      const flat = loft(
        [
          [0.44, w * 0.86, w * 0.76],
          [0.6, w * 0.97, w * 0.86],
          [0.98, w * 1.05, w * 0.95],
          [1.07, w * 1.03, w * 0.93],
          [1.1, w * 0.92, w * 0.84],
          [1.105, 0.0005, 0.0005],
        ],
        28,
        2,
        3.2,
      );
      part(flat, paint(colour), g);
      part(new THREE.BoxGeometry(w * 1.5, 0.03, w * 1.3), paint(light), g, 0, 1.105, 0, false);
      break;
    }
    case 9:
      for (let i = 0; i < 40; i++) {
        const k = i / 39;
        const a = i * 2.4;
        // Lower at the back than at the front, so the forehead and ears stay clear.
        const low = Math.sin(a) > 0.2 ? -62 : Math.sin(a) > -0.3 ? -34 : 26;
        const p = onHead(shape, a, -91 + (low + 91) * k ** 0.8, 0.02);
        lump(g, i % 3 ? colour : light, [p.x, p.y, p.z], [0.18, 0.17, 0.18]);
      }
      break;
  }
  return g;
}
