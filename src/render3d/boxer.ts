import * as THREE from 'three';
import { EXTRA } from '../face/config';
import type { Expr } from '../face/config';
import { drawFace } from '../face/draw';
import { HAIR_COLORS, bodyTone } from '../face/palette';
import type { Look } from '../fighters/types';
import { at } from '../util/math';
import { buildHair, headGeometry, headWidth, widthAt } from './head';
import { HEAD_Y } from './layout';
import { canvasTexture, disposeTree, glowSprite, part, toon } from './toon';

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

const HOT = new THREE.Color('#ffa51f');
const UP = new THREE.Vector3(0, 1, 0);

/** A cartoon boxer built from simple shapes, wearing the game's own drawn face. */
export class Boxer {
  /** Origin between the feet, facing +z. */
  root = new THREE.Group();
  torso = new THREE.Group();
  head = new THREE.Group();
  private arms: Arm[] = [];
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
    this.tex = canvasTexture(512, 608);
    const hair = toon(at(HAIR_COLORS, f.hairColor));
    const hg = headGeometry(f.head);
    part(hg, [toon('#ffffff', { map: this.tex }), f.hair ? hair : skin, skin], head);
    const w = headWidth(f.head);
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
    head.add(buildHair(f.hair, at(HAIR_COLORS, f.hairColor), f.head));
    if (f.extras & EXTRA.headband) {
      const red = toon('#d62839');
      const b = part(new THREE.CylinderGeometry(0.665, 0.7, 0.19, 36, 1), red, head, 0, 0.5, 0);
      const r = (widthAt(f.head, 0.5) + 0.05) / 0.68;
      b.scale.set(r, 1, r);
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
    const c = (this.tex.image as HTMLCanvasElement).getContext('2d');
    if (!c) return;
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

  dispose(): void {
    disposeTree(this.root);
  }
}
