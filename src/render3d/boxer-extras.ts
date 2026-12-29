import * as THREE from 'three';
import { EXTRA } from '../face/config';
import type { FaceConfig } from '../face/config';
import { shade } from '../util/color';
import { cord, lump, paint } from './boxer-mesh';
import { drawnAt, onHead, patch, shell } from './head';
import { part } from './toon';

const BLACK = '#14141c';
const RED = '#d62839';
const BACK = -Math.PI / 2;

/**
 * The face as it should be drawn on the skin: everything modelled in 3D is left out, so nothing
 * appears twice. The nose stays, because its 3D version sits exactly on top of it.
 */
export function drawnPart(f: FaceConfig): FaceConfig {
  const solid = EXTRA.headband | EXTRA.shades | EXTRA.eyepatch;
  const modelled = f.facial === 1 || f.facial === 2;
  return { ...f, hair: 0, facial: modelled ? 0 : f.facial, extras: f.extras & ~solid };
}

const put = (m: THREE.Mesh, p: THREE.Vector3): THREE.Mesh => {
  m.position.copy(p);
  return m;
};

function nose(g: THREE.Object3D, f: FaceConfig, skin: string): void {
  const dark = shade(skin, -0.12);
  const spot = (y: number, off = 0): THREE.Vector3 => drawnAt(f.head, 0, y, off);
  const oval = (c: string, y: number, w: number, h: number, d: number): THREE.Mesh =>
    put(lump(g, c, [0, 0, 0], [w, h, d]), spot(y));
  switch (f.nose) {
    case 1: {
      const bone = new THREE.ConeGeometry(0.12, 0.27, 4).rotateY(Math.PI / 4);
      put(part(bone, paint(skin), g), spot(8, 0.03)).rotation.x = -0.18;
      break;
    }
    case 2:
      oval(dark, 14, 0.14, 0.13, 0.15);
      break;
    case 3:
      oval(skin, 9, 0.115, 0.15, 0.17);
      break;
    case 4:
      oval(skin, 6, 0.06, 0.13, 0.08);
      oval(skin, 16, 0.14, 0.085, 0.12);
      for (const s of [-1, 1])
        put(
          lump(g, '#1a0a0a', [0, 0, 0], [0.03, 0.022, 0.03], false),
          drawnAt(f.head, s * 6, 18.5),
        ).position.z += 0.09;
      break;
    default:
      oval(dark, 16, 0.095, 0.075, 0.11);
  }
}

function facialHair(g: THREE.Object3D, f: FaceConfig, colour: string): void {
  if (f.facial === 1)
    for (const s of [-1, 1]) {
      const m = put(lump(g, colour, [0, 0, 0], [0.16, 0.058, 0.07]), drawnAt(f.head, s * 13, 35));
      m.rotation.set(0, s * 0.25, -s * 0.32);
      put(lump(g, colour, [0, 0, 0], [0.05, 0.05, 0.05]), drawnAt(f.head, s * 27, 39));
    }
  else if (f.facial === 2) part(patch(f.head, 0, 68, 14, 13, 0.08), paint(colour), g);
  else if (f.facial === 3) {
    // The drawn beard surrounds the mouth; this gives it a chin, sideburns and bulk.
    const top = (a: number): number => {
      const s = Math.sin(a);
      return s < -0.3 ? 91 : 6 + 58 * Math.max(0, s) ** 0.7 - Math.min(0, s) * 200;
    };
    part(
      shell(f.head, 0.06, () => 91, top),
      paint(colour),
      g,
    );
  }
}

const bandLine = (a: number): number => -49 - 9 * Math.sin(a);

/** Everything worn on the head that moves with it. */
export function buildFaceKit(g: THREE.Object3D, f: FaceConfig, skin: string, hair: string): void {
  nose(g, f, skin);
  facialHair(g, f, hair);
  if (f.extras & EXTRA.headband) {
    const off = f.hair === 9 ? 0.2 : 0.1;
    const band = shell(
      f.head,
      off,
      (a) => bandLine(a) + 10,
      (a) => bandLine(a) - 10,
    );
    part(band, paint(RED), g);
    const k = onHead(f.head, BACK, bandLine(BACK), off + 0.03);
    lump(g, RED, [k.x, k.y, k.z], [0.11, 0.1, 0.09]);
  }
  if (f.extras & EXTRA.eyepatch) {
    part(patch(f.head, -26, -12, 17, 16, 0.075), paint(BLACK), g);
    // The strap climbs over the other brow and runs round the back.
    const strap = (a: number): number => -34 - 6 * Math.cos(a) + (Math.sin(a) < 0 ? 12 : 0);
    part(
      shell(
        f.head,
        f.hair ? 0.066 : 0.02,
        // Long hair hides it at the back.
        (a) => strap(a) + (f.hair === 6 && Math.sin(a) < -0.1 ? -2.4 : 2.4),
        (a) => strap(a) - 2.4,
      ),
      paint(BLACK),
      g,
      0,
      0,
      0,
      false,
    );
  }
}

/** Loose ends of the headband, pivoting at the knot. */
export function buildTails(f: FaceConfig): THREE.Group {
  const g = new THREE.Group();
  for (const s of [-1, 1]) {
    const ribbon = new THREE.BoxGeometry(0.15, 0.62, 0.035, 1, 5).translate(0, -0.31, 0);
    const p = ribbon.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      // Narrow at the knot, wider and curling away from the neck at the end.
      const k = -p.getY(i) / 0.62;
      p.setXYZ(i, p.getX(i) * (0.55 + k * 0.6), p.getY(i), p.getZ(i) - 0.16 * k * k);
    }
    ribbon.computeVertexNormals();
    const m = part(ribbon, paint(s < 0 ? RED : shade(RED, -0.14)), g);
    m.rotation.set(0.25, 0, s * 0.42);
  }
  g.position.copy(onHead(f.head, BACK, bandLine(BACK), f.hair === 9 ? 0.25 : 0.15));
  return g;
}

/** Sunglasses are their own piece: they get knocked crooked. The pivot is the bridge of the nose. */
export function buildShades(f: FaceConfig): THREE.Group {
  const g = new THREE.Group();
  for (const s of [-1, 1]) {
    part(patch(f.head, s * 27, -14, 20, 15, 0.09, 3.6), paint(BLACK), g);
    const shine = patch(f.head, s * 27 - 9, -20, 6, 2.6, 0.1, 3);
    part(shine, paint('#aeb8d8'), g, 0, 0, 0, false);
    const y = -19;
    const pts = [1.05, 0.7, 0.35, -0.05].map((a) => {
      const p = onHead(f.head, a, y, 0.075);
      return [p.x * s, p.y, p.z] as const;
    });
    cord(g, BLACK, 0.03, pts);
  }
  const b = [-9, 0, 9].map((x) => drawnAt(f.head, x, -18, 0.08));
  cord(
    g,
    BLACK,
    0.03,
    b.map((p) => [p.x, p.y, p.z] as const),
  );
  return g;
}
