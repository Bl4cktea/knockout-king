// THROWAWAY SPIKE: a cartoon boxer built from simple shapes, wearing the game's own drawn face.
import * as THREE from 'three';
import { EXTRA } from '../../src/face/config';
import type { Expr } from '../../src/face/config';
import { drawFace } from '../../src/face/draw';
import { HAIR_COLORS, bodyTone } from '../../src/face/palette';
import type { Look } from '../../src/fighters/types';

const steps = new THREE.DataTexture(new Uint8Array([95, 165, 225, 255]), 4, 1, THREE.RedFormat);
steps.needsUpdate = true;

export const toon = (color: THREE.ColorRepresentation, extra = {}): THREE.MeshToonMaterial =>
  new THREE.MeshToonMaterial({ color, gradientMap: steps, ...extra });

const ink = new THREE.MeshBasicMaterial({ color: '#1a0a0a', side: THREE.BackSide });
ink.onBeforeCompile = (s) => {
  s.vertexShader = s.vertexShader.replace(
    '#include <begin_vertex>',
    'vec3 transformed = position + normal * 0.028;',
  );
};

/** A mesh with a comic outline (an inside-out, slightly fatter copy). */
export function part(
  geo: THREE.BufferGeometry,
  mat: THREE.Material | THREE.Material[],
  parent: THREE.Object3D,
  x = 0,
  y = 0,
  z = 0,
  outline = true,
): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  if (outline) m.add(new THREE.Mesh(geo, ink));
  parent.add(m);
  return m;
}

/* Same curve values as the 2D head outlines, so each head shape carries over. */
const SHAPES = [
  [62, 70, 66, 63, 38],
  [66, 72, 70, 72, 56],
  [68, 78, 76, 68, 46],
  [54, 62, 58, 56, 32],
];
const bez = (a: number, b: number, c: number, d: number, t: number): number => {
  const u = 1 - t;
  return u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d;
};

/** Head whose silhouette is the 2D outline; the face is projected flat onto the front half. */
function headGeometry(shape: number): THREE.BufferGeometry {
  const [t, m, w, j, c] = SHAPES[shape] as [number, number, number, number, number];
  const rows: [number, number][] = [];
  for (let i = 0; i <= 14; i++)
    rows.push([bez(0, t, m, w, i / 14), bez(-91, -91, -35, 12, i / 14)]);
  for (let i = 1; i <= 14; i++) rows.push([bez(w, j, c, 0, i / 14), bez(12, 62, 91, 91, i / 14)]);
  const SEG = 40;
  const pos: number[] = [];
  const uv: number[] = [];
  for (const [hw, y] of rows)
    for (let s = 0; s < SEG; s++) {
      const a = (s / SEG) * Math.PI * 2;
      const x = Math.cos(a) * hw;
      pos.push(x / 100, -y / 100, (Math.sin(a) * hw * 0.92) / 100);
      uv.push((x * 0.94) / 160 + 0.5, 0.5 - (y * 0.96) / 190);
    }
  const front: number[] = [];
  const back: number[] = [];
  const nape: number[] = [];
  for (let r = 0; r < rows.length - 1; r++)
    for (let s = 0; s < SEG; s++) {
      const n = (s + 1) % SEG;
      const [a, b, d, e] = [r * SEG + s, r * SEG + n, (r + 1) * SEG + s, (r + 1) * SEG + n];
      const low = (rows[r] as [number, number])[1] > 22;
      (s < SEG / 2 ? front : low ? nape : back).push(a, b, d, b, e, d);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex([...front, ...back, ...nape]);
  g.addGroup(0, front.length, 0);
  g.addGroup(front.length, back.length, 1);
  g.addGroup(front.length + back.length, nape.length, 2);
  g.computeVertexNormals();
  return g;
}

interface Arm {
  sign: number;
  shoulder: THREE.Vector3;
  upper: THREE.Mesh;
  lower: THREE.Mesh;
  elbow: THREE.Mesh;
  glove: THREE.Group;
  glow: THREE.Sprite;
  leather: THREE.MeshToonMaterial;
}

const glowTex = ((): THREE.Texture => {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d') as CanvasRenderingContext2D;
  const r = g.createRadialGradient(64, 64, 4, 64, 64, 64);
  r.addColorStop(0, 'rgba(255,255,255,1)');
  r.addColorStop(0.4, 'rgba(255,255,255,.4)');
  r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
})();
export const glowSprite = (color: string): THREE.Sprite =>
  new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: glowTex,
      color,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      transparent: true,
    }),
  );

export const HEAD_Y = 3.4;
const HOT = new THREE.Color('#ffa51f');
const UP = new THREE.Vector3(0, 1, 0);

export class Boxer {
  /** Origin between the feet, facing +z. */
  root = new THREE.Group();
  torso = new THREE.Group();
  head = new THREE.Group();
  private arms: Arm[] = [];
  private cv = document.createElement('canvas');
  private tex: THREE.CanvasTexture;
  private lastKey = '';

  constructor(private look: Look) {
    const f = look.face;
    const tone = bodyTone(f.skin);
    const skin = toon(tone.base);
    const { root, torso, head } = this;
    root.add(torso);

    // legs, boots and trunks
    for (const s of [-1, 1]) {
      const z = s * 0.16;
      part(new THREE.CapsuleGeometry(0.23, 0.55, 6, 16), skin, root, s * 0.42, 0.72, z);
      part(new THREE.CapsuleGeometry(0.25, 0.22, 6, 16), toon('#f4f4f8'), root, s * 0.44, 0.38, z);
      const shoe = part(
        new THREE.SphereGeometry(0.29, 20, 14),
        toon(look.trunks),
        root,
        s * 0.45,
        0.17,
        z + 0.12,
      );
      shoe.scale.set(0.95, 0.62, 1.4);
      const leg = part(
        new THREE.CylinderGeometry(0.4, 0.5, 0.62, 24),
        toon(look.trunks),
        root,
        s * 0.36,
        1.05,
        z * 0.5,
      );
      leg.rotation.z = s * 0.1;
      part(new THREE.BoxGeometry(0.05, 0.55, 0.16), toon(look.trim), leg, s * 0.45, 0, 0, false);
    }
    const hips = part(
      new THREE.CylinderGeometry(0.66, 0.74, 0.4, 28),
      toon(look.trunks),
      torso,
      0,
      1.28,
      0,
    );
    hips.scale.z = 0.72;
    const band = part(
      new THREE.CylinderGeometry(0.69, 0.69, 0.2, 28),
      toon(look.trim),
      torso,
      0,
      1.5,
      0,
    );
    band.scale.z = 0.72;

    // torso
    const prof = [
      [0.01, 0],
      [0.64, 0.02],
      [0.66, 0.2],
      [0.78, 0.5],
      [0.94, 0.78],
      [0.92, 0.98],
      [0.62, 1.16],
      [0.3, 1.26],
      [0.01, 1.28],
    ].map(([x, y]) => new THREE.Vector2(x, y));
    const chest = part(
      new THREE.LatheGeometry(new THREE.SplineCurve(prof).getPoints(40), 36),
      skin,
      torso,
      0,
      1.48,
      0,
    );
    chest.scale.z = 0.66;
    const mus = toon(tone.light);
    for (const s of [-1, 1]) {
      const pec = part(new THREE.SphereGeometry(0.36, 20, 14), mus, torso, s * 0.36, 2.26, 0.42);
      pec.scale.set(1.05, 0.72, 0.62);
      for (let i = 0; i < 3; i++) {
        const ab = part(
          new THREE.SphereGeometry(0.15, 14, 10),
          mus,
          torso,
          s * 0.16,
          1.94 - i * 0.18,
          0.43 - i * 0.015,
          false,
        );
        ab.scale.set(1, 0.62, 0.5);
      }
    }
    part(new THREE.CylinderGeometry(0.3, 0.4, 0.4, 20), skin, torso, 0, 2.72, 0);

    // head: the drawn face wrapped on the front, hair in 3D
    this.cv.width = 512;
    this.cv.height = 608;
    this.tex = new THREE.CanvasTexture(this.cv);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.tex.anisotropy = 4;
    const hair = toon(HAIR_COLORS[f.hairColor] as string);
    const hg = headGeometry(f.head);
    part(hg, [toon('#ffffff', { map: this.tex }), f.hair ? hair : skin, skin], head);
    const w = (SHAPES[f.head] as number[])[2]! / 100;
    for (const s of [-1, 1]) {
      const ear = part(
        new THREE.SphereGeometry(0.15, 16, 12),
        skin,
        head,
        s * (w + 0.02),
        -0.06,
        0,
      );
      ear.scale.set(0.7, 1.05, 0.6);
    }
    if (f.hair === 2) {
      const q = part(new THREE.SphereGeometry(0.4, 24, 16), hair, head, 0.06, 0.84, 0.14);
      q.scale.set(1.15, 0.5, 1);
      q.rotation.z = -0.12;
    } else if (f.hair === 3) {
      for (let r = 0; r < 3; r++)
        for (let i = -2; i <= 2; i++) {
          const sp = part(
            new THREE.ConeGeometry(0.17, 0.62, 10),
            hair,
            head,
            i * 0.23,
            0.92 - Math.abs(i) * 0.1 - r * 0.08,
            0.22 - r * 0.28,
          );
          sp.rotation.set(-0.25 * r + 0.1, 0, -i * 0.24);
        }
    }
    if (f.extras & EXTRA.headband) {
      const red = toon('#d62839');
      const b = part(new THREE.CylinderGeometry(0.665, 0.7, 0.19, 36, 1), red, head, 0, 0.5, 0);
      b.scale.set(f.head === 2 ? 1.03 : 0.95, 1, 0.97);
      for (const s of [-1, 1]) {
        const tail = part(new THREE.ConeGeometry(0.1, 0.5, 8), red, head, s * 0.1, 0.36, -0.75);
        tail.rotation.set(-0.5, 0, s * 0.5);
      }
    }
    head.position.set(0, HEAD_Y, 0.1);
    torso.add(head);

    // arms and gloves
    for (const sign of [-1, 1]) {
      const leather = toon(look.gloves[0]);
      const glove = new THREE.Group();
      const fist = part(new THREE.SphereGeometry(0.36, 28, 20), leather, glove);
      fist.scale.set(1, 0.95, 1.08);
      const thumb = part(
        new THREE.SphereGeometry(0.15, 16, 12),
        leather,
        glove,
        -sign * 0.27,
        0.08,
        0.1,
      );
      thumb.scale.set(0.8, 1, 1.4);
      const cuff = part(
        new THREE.CylinderGeometry(0.25, 0.28, 0.24, 20),
        toon('#ffffff'),
        glove,
        0,
        0,
        -0.4,
      );
      cuff.rotation.x = Math.PI / 2;
      const glow = glowSprite('#ffc93d');
      glow.scale.setScalar(2.6);
      glove.add(glow);
      torso.add(glove);
      const tube = new THREE.CylinderGeometry(0.2, 0.2, 1, 16);
      this.arms.push({
        sign,
        shoulder: new THREE.Vector3(sign * 0.92, 2.32, 0),
        upper: part(tube, skin, torso),
        lower: part(tube, skin, torso),
        elbow: part(new THREE.SphereGeometry(0.2, 16, 12), skin, torso, 0, 0, 0, false),
        glove,
        glow,
        leather,
      });
      part(new THREE.SphereGeometry(0.31, 20, 14), skin, torso, sign * 0.92, 2.32, 0);
    }
  }

  /** Redraw the face with the game's own code: expressions, blinking and bruises included. */
  face(expr: Expr, t: number, damage: number, flash: number): void {
    const key = `${expr}|${Math.floor(t * 20)}|${damage.toFixed(2)}|${flash.toFixed(1)}`;
    if (key === this.lastKey) return;
    this.lastKey = key;
    const c = this.cv.getContext('2d') as CanvasRenderingContext2D;
    const f = this.look.face;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = bodyTone(f.skin).base;
    c.fillRect(0, 0, 512, 608);
    c.setTransform(3.2, 0, 0, 3.2, 256, 304);
    // Volume hair and headband are 3D; keep only the hairline from the drawing.
    const flat = { ...f, hair: f.hair ? 1 : 0, extras: f.extras & ~EXTRA.headband };
    drawFace(c, flat, { expr, t, damage, flash });
    this.tex.needsUpdate = true;
  }

  /** Put a glove at a local position; the arm bends to follow. */
  hand(i: 0 | 1, p: THREE.Vector3, size: number, glow: number): void {
    const a = this.arms[i] as Arm;
    a.glove.position.copy(p);
    a.glove.scale.setScalar(size);
    a.glow.material.opacity = glow;
    a.glow.visible = glow > 0.03;
    a.leather.color.set(this.look.gloves[0]).lerp(HOT, Math.min(1, glow * 2.2));
    const dir = p.clone().sub(a.shoulder);
    const d = dir.length();
    dir.normalize();
    a.glove.quaternion.setFromUnitVectors(
      new THREE.Vector3(0, 0, 1),
      dir
        .clone()
        .lerp(new THREE.Vector3(0, 0.25, 1), 0.55)
        .normalize(),
    );
    const L = Math.max(0.72, d * 0.505);
    const h = Math.sqrt(Math.max(0, L * L - (d * d) / 4));
    const pole = new THREE.Vector3(a.sign * 0.8, -0.8, -0.1);
    pole.addScaledVector(dir, -pole.dot(dir)).normalize();
    const elbow = a.shoulder.clone().lerp(p, 0.5).addScaledVector(pole, h);
    a.elbow.position.copy(elbow);
    const wrist = p.clone().addScaledVector(dir, -0.2 * size);
    for (const [m, from, to] of [
      [a.upper, a.shoulder, elbow],
      [a.lower, elbow, wrist],
    ] as const) {
      const v = to.clone().sub(from);
      m.position.copy(from).addScaledVector(v, 0.5);
      m.scale.y = v.length();
      m.quaternion.setFromUnitVectors(UP, v.normalize());
    }
  }
}
