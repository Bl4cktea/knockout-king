import * as THREE from 'three';
import type { BodyTone } from '../face/palette';
import type { Look } from '../fighters/types';
import { shade } from '../util/color';
import type { Build } from './boxer-build';
import { cord, loft, lump, paint, section, seg } from './boxer-mesh';
import type { Row } from './boxer-mesh';
import { HEAD_Y } from './layout';
import { part } from './toon';

const WHITE = '#f4f4f8';
const GOLD = '#ffd23f';

/** The trunk's outline from the hips (y = 0) up into the neck. */
function trunkRows(b: Build): Row[] {
  const s = b.shoulder - b.hip;
  const [cw, cd] = b.chest;
  const [ww, wd] = b.waist;
  // The neck stops inside the jaw, however short it is.
  const chin = HEAD_Y + b.headUp - b.hip - 0.91 * b.headSize;
  const throat = Math.max(s + 0.26 + b.trap, chin + 0.06);
  return [
    [-0.1, b.seat[0] * 0.9, b.seat[1] * 0.9],
    [0.14, (b.seat[0] + ww) / 2, (b.seat[1] + wd) / 2, b.belly * 0.4],
    [s * 0.34, ww, wd, b.belly * 0.7],
    [s * 0.62, (ww + cw * 1.5) / 2.5, (wd + cd) / 2, b.belly * 0.3],
    [s * 0.86, cw, cd],
    [s + 0.04, cw * 0.95, cd * 0.86, -0.02],
    [s + 0.13 + b.trap * 0.5, b.neck + (cw - b.neck) * 0.52, cd * 0.6, -0.05],
    [s + 0.2 + b.trap, b.neck + 0.07 + b.trap * 0.4, b.neck + 0.06, -0.04],
    [throat - 0.04, b.neck, b.neck, -0.02],
    [throat + 0.24, b.neck * 0.72, b.neck * 0.72, 0.02],
  ];
}

/** Chest, back, waistband and the seat of the trunks, around a pivot at the hips. */
export function buildTorso(b: Build, look: Look, tone: BodyTone): THREE.Group {
  const g = new THREE.Group();
  const rows = trunkRows(b);
  const s = b.shoulder - b.hip;
  const [cw, cd] = b.chest;
  const crease = shade(tone.base, -0.38);
  const at = (y: number): { w: number; d: number; z: number } => section(rows, y);
  /** Front (+1) or back (-1) surface depth at a height, `x` from the middle. */
  const depth = (y: number, x: number, side: number): number => {
    const { w, d, z } = at(y);
    return z + side * d * Math.sqrt(Math.max(0, 1 - (x / w) ** 2));
  };
  part(loft(rows, 32, 3, 2.25), paint(tone.base), g);

  const lean = b.belly === 0;
  for (const k of [-1, 1]) {
    // front: chest and stomach
    const py = s * 0.8;
    const pec = lump(
      g,
      tone.light,
      [k * cw * 0.45, py, depth(py, cw * 0.45, 1) - cd * 0.16],
      [cw * 0.46, s * 0.2, cd * 0.34],
      false,
    );
    pec.rotation.z = k * 0.12;
    const fold = [0.1, 0.4, 0.72, 0.9].map((u, i): [number, number, number] => {
      const y = py - s * [0.17, 0.2, 0.15, 0.02][i]!;
      return [k * cw * u, y, depth(y, cw * u, 1) + 0.035];
    });
    cord(g, crease, 0.018, fold);
    if (lean)
      for (let i = 0; i < 3; i++) {
        const y = s * (0.5 - i * 0.135);
        const x = at(y).w * 0.24;
        lump(g, tone.light, [k * x, y, depth(y, x, 1) - 0.03], [x * 0.86, s * 0.06, 0.07], false);
      }

    // back: shoulder blades, the wide muscles under the arms, and the small of the back
    const by = s * 0.84;
    const bx = cw * 0.42;
    const blade = lump(
      g,
      tone.light,
      [k * bx, by, depth(by, bx, -1) + cd * 0.12],
      [cw * 0.33, s * 0.2, cd * 0.24],
      false,
    );
    blade.rotation.z = -k * 0.3;
    const edge = [
      [0.2, 0.93],
      [0.24, 0.72],
      [0.46, 0.62],
      [0.7, 0.68],
    ].map(([u = 0, v = 0]): [number, number, number] => [
      k * cw * u,
      s * v,
      depth(s * v, cw * u, -1) - 0.025,
    ]);
    cord(g, crease, 0.02, edge);
    const ly = s * 0.48;
    const lx = at(ly).w * 0.62;
    const lat = lump(
      g,
      tone.light,
      [k * lx, ly, depth(ly, lx, -1) + 0.06],
      [at(ly).w * 0.3, s * 0.24, 0.13],
      false,
    );
    lat.rotation.z = -k * 0.32;
    const low = s * 0.3;
    lump(
      g,
      tone.light,
      [k * 0.14, low, depth(low, 0.14, -1) + 0.02],
      [0.09, s * 0.17, 0.07],
      false,
    );
  }
  // breastbone, navel and spine
  const mid = (v: number, side: number): [number, number, number] => {
    const y = s * v;
    return [0, y, depth(y, 0, side) + side * 0.02];
  };
  cord(g, crease, 0.016, [mid(0.92, 1), mid(0.8, 1), mid(0.64, 1)]);
  lump(g, crease, mid(0.24, 1), [0.03, 0.04, 0.02], false);
  cord(g, crease, 0.022, [mid(1, -1), mid(0.8, -1), mid(0.5, -1), mid(0.24, -1)]);

  // trunks: the seat, a wide elastic waistband with a stripe, and a drawstring
  const [sw, sd] = b.seat;
  const z = b.belly * 0.35;
  const seat: Row[] = [
    [-0.3, sw * 0.98, sd * 1.06, z * 0.4],
    [-0.12, sw * 1.07, sd * 1.12, z * 0.6],
    [0.1, sw * 1.04, sd * 1.1, z],
    [0.24, sw * 0.98 + b.belly * 0.1, sd * 1.02 + b.belly * 0.14, z],
  ];
  part(loft(seat, 28, 2, 2.2), paint(look.trunks), g);
  const top = seat[3] as Row;
  const band = (y0: number, y1: number, grow: number, colour: string, ink: boolean): void => {
    const [w, d] = [top[1] + grow, top[2] + grow];
    const rows: Row[] = [
      [y0, w - 0.05, d - 0.05, z],
      [y0 + 0.01, w, d, z],
      [y1 - 0.01, w, d, z],
      [y1, w - 0.05, d - 0.05, z],
    ];
    part(loft(rows, 28, 1, 2.2), paint(colour), g, 0, 0, 0, ink);
  };
  band(0.13, 0.33, 0.03, look.trim, true);
  band(0.2, 0.26, 0.036, shade(look.trunks, -0.12), false);
  for (const k of [-1, 1])
    cord(g, WHITE, 0.022, [
      [k * 0.03, 0.16, z + top[2] + 0.05],
      [k * 0.08, 0.02, z + top[2] + 0.13],
      [k * 0.06, -0.12, z + top[2] + 0.12],
    ]);
  return g;
}

/** Thigh, hanging down from the hip with a length of 1. */
export function buildThigh(b: Build, tone: BodyTone): THREE.Group {
  const t = b.thigh;
  const g = new THREE.Group();
  const rows: Row[] = [
    [-1.1, 0.0005, 0.0005],
    [-1, t * 0.7, t * 0.7],
    [-0.88, t * 0.78, t * 0.82, 0.02],
    [-0.45, t * 0.96, t, 0.03],
    [0, t * 0.76, t * 0.76],
    [0.04, 0.0005, 0.0005],
  ];
  part(loft(rows, 18, 2), paint(tone.base), g);
  return g;
}

/** Knee, calf and the shaft of a laced boot, with a length of 1. The knee is at the top. */
export function buildShin(b: Build, look: Look, tone: BodyTone): THREE.Group {
  const c = b.calf;
  const g = new THREE.Group();
  const leg: Row[] = [
    [0.3, c * 0.8, c * 0.8],
    [0.62, c * 1.05, c * 1.14, -0.05],
    [0.86, c * 0.86, c * 0.9, -0.01],
    [1, c * 0.84, c * 0.9, 0.02],
    [1.1, 0.0005, 0.0005],
  ];
  part(loft(leg, 16, 2), paint(tone.base), g);
  lump(g, tone.light, [0, 0.98, c * 0.62], [c * 0.52, 0.12, c * 0.4], false);
  const shaft: Row[] = [
    [-0.02, c * 0.8, c * 0.86],
    [0.2, c * 0.86, c * 0.9],
    [0.52, c * 1.12, c * 1.18, -0.03],
    [0.55, c * 0.9, c * 0.9, -0.03],
  ];
  part(loft(shaft, 16, 2), paint(WHITE), g);
  const cuff: Row[] = [
    [0.44, c * 1.0, c * 1.04, -0.03],
    [0.45, c * 1.18, c * 1.24, -0.03],
    [0.56, c * 1.2, c * 1.26, -0.03],
    [0.57, c * 0.95, c * 0.95, -0.03],
  ];
  part(loft(cuff, 16, 1), paint(look.trim), g, 0, 0, 0, false);
  for (let i = 0; i < 3; i++) {
    const y = 0.1 + i * 0.11;
    const zf = c * (0.9 + i * 0.07) + 0.012;
    for (const k of [-1, 1])
      cord(g, look.trunks, 0.016, [
        [-k * c * 0.36, y - 0.05, zf - 0.035],
        [k * c * 0.36, y + 0.05, zf - 0.035],
      ]);
  }
  return g;
}

/** The foot of the boot. The ankle is the origin and the toes point to +z. */
export function buildFoot(b: Build, look: Look): THREE.Group {
  const g = new THREE.Group();
  const k = b.calf / 0.22;
  const top = new THREE.SphereGeometry(1, seg(20, 8), seg(14, 4), 0, Math.PI * 2, 0, Math.PI / 2);
  part(top.scale(0.23 * k, 0.24, 0.4), paint(look.trunks), g, 0, -0.13, 0.14);
  part(top.clone().scale(0.7, 0.66, 0.5), paint(WHITE), g, 0, -0.12, 0.36, false);
  const sole: Row[] = [
    [-0.2, 0.22 * k, 0.4],
    [-0.19, 0.25 * k, 0.43],
    [-0.12, 0.25 * k, 0.43],
    [-0.11, 0.2 * k, 0.38],
  ];
  part(loft(sole, 20, 1, 2.3), paint(WHITE), g, 0, 0, 0.14);
  return g;
}

/** One leg of the trunks: a flared tube hanging from the hip, with a side stripe and hem. */
export function buildTrunkLeg(b: Build, look: Look, sign: number): THREE.Group {
  const g = new THREE.Group();
  const w = Math.max(b.thigh * 1.3, b.seat[0] * 0.52);
  const d = Math.max(b.thigh * 1.36, b.seat[1] * 0.9);
  const L = 0.62;
  const tube: Row[] = [
    [-L, w * 0.9, d * 0.9],
    [-L + 0.01, w * 1.16, d * 1.14],
    [-0.3, w * 1.06, d * 1.06],
    [0.02, w * 0.94, d * 0.94],
    [0.12, w * 0.7, d * 0.7],
  ];
  part(loft(tube, 22, 2, 2.2), paint(look.trunks), g);
  const hem: Row[] = [
    [-L - 0.012, w * 1.0, d * 1.0],
    [-L, w * 1.18, d * 1.16],
    [-L + 0.09, w * 1.16, d * 1.145],
    [-L + 0.1, w * 1.0, d * 1.0],
  ];
  part(loft(hem, 22, 1, 2.2), paint(look.trim), g, 0, 0, 0, false);
  // stripe down the outside seam, lying on the cloth
  const mid = sign > 0 ? 0 : Math.PI;
  const strip = tube.slice(0, 4).map(([y, tw, td]): Row => [y, tw + 0.012, td + 0.012]);
  const stripe = loft(strip, 6, 2, 2.2, [mid - 0.2, mid + 0.2]);
  part(stripe, paint(look.trim), g, 0, 0, 0, false);
  return g;
}

/** Upper arm with its shoulder cap, length 1, the shoulder at the bottom. */
export function buildUpperArm(b: Build, tone: BodyTone): THREE.Group {
  const r = b.upper;
  const g = new THREE.Group();
  const rows: Row[] = [
    [-0.36, 0.0005, 0.0005],
    [-0.28, r * 0.9, r * 0.9],
    [-0.06, r * 1.42, r * 1.42],
    [0.2, r * 1.3, r * 1.3],
    [0.42, r * 0.94, r * 0.94],
    [0.68, r * 1.08, r * 1.08],
    [1, r * 0.8, r * 0.8],
    [1.12, 0.0005, 0.0005],
  ];
  part(loft(rows, 18, 2), paint(tone.base), g);
  return g;
}

/** Forearm, length 1, the elbow at the bottom, ending in white hand wraps. */
export function buildForearm(b: Build, tone: BodyTone): THREE.Group {
  const r = b.fore;
  const g = new THREE.Group();
  const rows: Row[] = [
    [-0.2, 0.0005, 0.0005],
    [-0.12, r * 0.62, r * 0.62],
    [0.02, r * 0.9, r * 0.9],
    [0.28, r * 1.14, r * 1.14],
    [0.8, r * 0.76, r * 0.76],
    [1, r * 0.7, r * 0.7],
  ];
  part(loft(rows, 16, 2), paint(tone.base), g);
  const wrap: Row[] = [
    [0.68, r * 0.8, r * 0.8],
    [0.69, r * 0.92, r * 0.92],
    [0.99, r * 0.82, r * 0.82],
    [1, r * 0.6, r * 0.6],
  ];
  part(loft(wrap, 16, 1), paint(WHITE), g, 0, 0, 0, false);
  return g;
}

/** A laced glove punching towards +z. `sign` is the side of the body it is on. */
export function buildGlove(look: Look, sign: number): THREE.Group {
  const g = new THREE.Group();
  const [light, dark] = look.gloves;
  // The padding bulges over the knuckles and narrows to the wrist; built upwards, then tipped over.
  const fist: Row[] = [
    [-0.36, 0.2, 0.19],
    [-0.2, 0.27, 0.25],
    [0, 0.36, 0.33, 0.01],
    [0.18, 0.38, 0.34, 0.02],
    [0.32, 0.29, 0.25, -0.01],
    [0.39, 0.13, 0.11, -0.03],
    [0.4, 0.0005, 0.0005, -0.03],
  ];
  const f = part(loft(fist, 26, 3, 2.3), paint(light), g);
  f.rotation.x = Math.PI / 2;
  const thumb = lump(g, light, [-sign * 0.31, 0.07, 0.06], [0.12, 0.14, 0.22]);
  thumb.rotation.y = sign * 0.22;
  // seam round the padding, and the crease where the fingers fold
  const seam = Array.from({ length: 9 }, (_, i): [number, number, number] => {
    const a = (i / 8) * Math.PI;
    return [Math.cos(a) * 0.375, Math.sin(a) * 0.33 - 0.01, 0.13];
  });
  cord(g, dark, 0.018, seam);
  cord(g, dark, 0.016, [
    [-0.24, -0.1, 0.34],
    [0, -0.12, 0.395],
    [0.24, -0.1, 0.34],
  ]);
  const cuff: Row[] = [
    [-0.6, 0.0005, 0.0005],
    [-0.605, 0.2, 0.2],
    [-0.61, 0.285, 0.275],
    [-0.36, 0.245, 0.235],
    [-0.34, 0.18, 0.18],
  ];
  part(loft(cuff, 20, 1), paint(WHITE), g).rotation.x = Math.PI / 2;
  const trim = new THREE.TorusGeometry(0.275, 0.03, seg(8, 4), seg(22, 10));
  part(trim, paint(dark), g, 0, 0, -0.58, false);
  for (let i = 0; i < 3; i++)
    for (const k of [-1, 1])
      cord(g, dark, 0.014, [
        [-k * 0.08, 0.25 + i * 0.008, -0.38 - i * 0.065],
        [k * 0.08, 0.25 + i * 0.008, -0.42 - i * 0.065],
      ]);
  return g;
}

/** The title belt: leather strap, three gold plates and a red star. */
export function buildBelt(b: Build): THREE.Group {
  const g = new THREE.Group();
  const [w, d] = [b.seat[0] * 1.02 + 0.07, b.seat[1] * 1.06 + 0.07];
  const strap: Row[] = [
    [0.08, w - 0.06, d - 0.06],
    [0.09, w, d],
    [0.37, w, d],
    [0.38, w - 0.06, d - 0.06],
  ];
  part(loft(strap, 28, 1, 2.2), paint('#3a1420'), g);
  const plate = (x: number, z: number, r: number, turn: number): THREE.Group => {
    const p = new THREE.Group();
    const disc = (rad: number, c: string, z0: number, sides: number, ink: boolean): void => {
      const m = part(new THREE.CylinderGeometry(rad, rad, 0.05, sides), paint(c), p, 0, 0, z0, ink);
      m.rotation.x = Math.PI / 2;
    };
    disc(r, GOLD, 0, 26, true);
    disc(r * 0.8, '#e0a013', 0.02, 26, false);
    disc(r * 0.68, GOLD, 0.03, 26, false);
    p.position.set(x, 0.23, z);
    p.rotation.y = turn;
    g.add(p);
    return p;
  };
  const main = plate(0, d + 0.03, 0.33, 0);
  // A circle of ten corners with every other one pulled in is a star.
  const star = new THREE.CircleGeometry(0.17, 10, Math.PI / 2);
  const corner = star.getAttribute('position');
  for (let i = 2; i < corner.count; i += 2)
    corner.setXY(i, corner.getX(i) * 0.44, corner.getY(i) * 0.44);
  part(star, paint('#d62839'), main, 0, 0, 0.065, false);
  for (const k of [-1, 1]) plate(k * w * 0.74, d * 0.74, 0.17, k * 0.75);
  return g;
}
