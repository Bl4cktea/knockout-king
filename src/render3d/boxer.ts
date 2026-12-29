import * as THREE from 'three';
import { EXTRA } from '../face/config';
import type { Expr } from '../face/config';
import { drawFace } from '../face/draw';
import { HAIR_COLORS, bodyTone } from '../face/palette';
import type { Look } from '../fighters/types';
import { at } from '../util/math';
import * as body from './boxer-body';
import { buildFor } from './boxer-build';
import type { Build } from './boxer-build';
import { buildFaceKit, buildShades, buildTails, drawnPart } from './boxer-extras';
import { buildScalp } from './boxer-hair';
import { bake, cord, lump, paint } from './boxer-mesh';
import { Moods, Trail } from './boxer-motion';
import { buildHair, headGeometry, headWidth, onHead } from './head';
import { HEAD_Y } from './layout';
import { canvasTexture, disposeTree, glowSprite, part, toon } from './toon';

interface Limb {
  sign: number;
  upper: THREE.Mesh;
  lower: THREE.Mesh;
}
interface Arm extends Limb {
  glove: THREE.Mesh;
  glow: THREE.Sprite;
  leather: THREE.MeshToonMaterial;
}
interface Leg extends Limb {
  foot: THREE.Mesh;
  /** This side's leg of the trunks, hanging loosely round the thigh. */
  trunk: THREE.Mesh;
}

const HOT = new THREE.Color('#ffa51f');
const UP = new THREE.Vector3(0, 1, 0);
const DOWN = new THREE.Vector3(0, -1, 0);
const FORWARD = new THREE.Vector3(0, 0, 1);
const ANKLE = 0.24;

// Scratch values, so posing allocates nothing.
const from = new THREE.Vector3();
const dir = new THREE.Vector3();
const pole = new THREE.Vector3();
const mid = new THREE.Vector3();
const end = new THREE.Vector3();
const aim = new THREE.Vector3();
const euler = new THREE.Euler();
const turn = new THREE.Quaternion();
const guard = new THREE.Vector3();

/** Stretch a length-1 piece between two points. */
function span(m: THREE.Mesh, a: THREE.Vector3, b: THREE.Vector3, along: THREE.Vector3): void {
  aim.copy(b).sub(a);
  m.position.copy(a);
  m.scale.y = aim.length();
  m.quaternion.setFromUnitVectors(along, aim.normalize());
}

/** Where the elbow or knee goes when each half of a limb is at least `least` long. */
function bend(a: THREE.Vector3, b: THREE.Vector3, least: number): void {
  dir.copy(b).sub(a);
  const d = dir.length();
  dir.normalize();
  const half = Math.max(least, d * 0.505);
  pole.addScaledVector(dir, -pole.dot(dir)).normalize();
  mid
    .copy(a)
    .lerp(b, 0.5)
    .addScaledVector(pole, Math.sqrt(Math.max(0, half * half - (d * d) / 4)));
}

/**
 * A cartoon boxer built from simple shapes, wearing the game's own drawn face. Every piece that
 * moves as one is baked into a single mesh. Order when posing: `torso`, then `settle`, then `foot`
 * and `hand`, which take positions in the boxer's own space and make the limbs follow.
 */
export class Boxer {
  /** Origin between the feet, facing +z. */
  root = new THREE.Group();
  /** Pivots at the hips. */
  torso = new THREE.Group();
  head = new THREE.Group();
  readonly build: Build;
  readonly moods = new Moods();
  /** The title belt, on the Champ only. */
  readonly belt: THREE.Mesh | null = null;
  /** Where this boxer's punches are aimed, in world space. */
  readonly mark = new THREE.Vector3(0, HEAD_Y, 0);
  private arms: Arm[] = [];
  private legs: Leg[] = [];
  private tails: THREE.Group | null = null;
  private shades: THREE.Group | null = null;
  private tex: THREE.CanvasTexture;
  private lastKey = '';
  /** Body, and head: apart so a hit can flash the head alone. */
  private skins: readonly [THREE.MeshToonMaterial, THREE.MeshToonMaterial];
  private faceMat: THREE.MeshToonMaterial;
  private hem = 0;
  private swing = { x: new Trail(130, 11, 0.5), hem: new Trail(220, 13, 0.3) };

  /** `build` is a fighter id, or 'player'. It sets the body; the look sets face, hair and kit. */
  constructor(
    private look: Look,
    build?: string,
  ) {
    const f = look.face;
    const b = (this.build = buildFor(build));
    const tone = bodyTone(f.skin);
    const mat = toon('#ffffff', { vertexColors: true });
    const headMat = toon('#ffffff', { vertexColors: true });
    this.skins = [mat, headMat];
    const { root, torso, head } = this;
    root.add(torso, head);
    torso.position.y = b.hip;
    bake(body.buildTorso(b, look, tone), mat, torso);
    if (build === 'champ') {
      this.belt = bake(body.buildBelt(b), mat, torso);
      this.belt.visible = false;
    }

    // Left and right legs are mirror images only in their trunks, so the rest is shared.
    for (const sign of [-1, 1]) {
      this.legs.push({
        sign,
        upper: bake(body.buildThigh(b, tone), mat, root),
        lower: bake(body.buildShin(b, look, tone), mat, root),
        foot: bake(body.buildFoot(b, look), mat, root),
        trunk: bake(body.buildTrunkLeg(b, look, sign), mat, root),
      });
      const leather = toon('#ffffff', { vertexColors: true });
      const glove = bake(body.buildGlove(look, sign), leather, root);
      const glow = glowSprite('#ffc93d');
      glow.scale.setScalar(2.6);
      glove.add(glow);
      this.arms.push({
        sign,
        upper: bake(body.buildUpperArm(b, tone), mat, root),
        lower: bake(body.buildForearm(b, tone), mat, root),
        glove,
        glow,
        leather,
      });
    }

    // head: the drawn face on the front half, everything else modelled and baked together
    const hair = at(HAIR_COLORS, f.hairColor);
    const skull = headGeometry(f.head);
    const face = new THREE.BufferGeometry();
    for (const k of ['position', 'normal', 'uv']) face.setAttribute(k, skull.getAttribute(k));
    const all = skull.getIndex()?.array ?? [];
    const cut = skull.groups[0]?.count ?? 0;
    face.setIndex([...all].slice(0, cut));
    this.tex = canvasTexture(512, 608);
    this.faceMat = toon('#ffffff', { map: this.tex });
    part(face, this.faceMat, head, 0, 0, 0, false);

    const kit = new THREE.Group();
    const back = skull.clone();
    back.clearGroups();
    back.setIndex([...all].slice(cut));
    part(back, paint(tone.base), kit, 0, 0, 0, false);
    for (const s of [-1, 1]) {
      const x = s * (headWidth(f.head) + 0.02);
      lump(kit, tone.base, [x, -0.06, -0.02], [0.105, 0.165, 0.1]);
      lump(kit, tone.dark, [x + s * 0.05, -0.06, 0.035], [0.05, 0.1, 0.055], false);
    }
    if (f.hair < 2)
      // Bare napes get a couple of folds.
      for (const y of [44, 58]) {
        const pts = [-2.1, -Math.PI / 2, -1.04].map((a) => onHead(f.head, a, y, 0.004));
        cord(
          kit,
          tone.dark,
          0.018,
          pts.map((p) => [p.x, p.y, p.z] as const),
        );
      }
    buildScalp(kit, f.hair, hair, f.head);
    kit.add(buildHair(f.hair, hair, f.head));
    buildFaceKit(kit, f, tone.base, hair);
    bake(kit, headMat, head, [this.hull(skull)]);
    if (f.extras & EXTRA.headband) this.tails = this.hang(buildTails(f), headMat);
    if (f.extras & EXTRA.shades) this.shades = this.hang(buildShades(f), headMat);
    this.stand();
  }

  /** The whole head's outline, without the extras an outline has no use for. */
  private hull(skull: THREE.BufferGeometry): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', skull.getAttribute('position'));
    g.setAttribute('normal', skull.getAttribute('normal'));
    return g.setIndex(skull.getIndex());
  }

  /** A baked piece on the head that keeps a pivot of its own. */
  private hang(g: THREE.Group, mat: THREE.Material): THREE.Group {
    const pivot = new THREE.Group();
    pivot.position.copy(g.position);
    g.position.set(0, 0, 0);
    bake(g, mat, pivot);
    this.head.add(pivot);
    return pivot;
  }

  /** Redraw the face with the game's own code: expressions, blinking and bruises included. */
  face(expr: Expr, t: number, damage: number, flash: number): void {
    // Glasses get knocked crooked by a punch and slide off the eyes for a knockout.
    this.shades?.rotation.set(0, 0, expr === 'hit' ? 0.16 : expr === 'ko' ? -0.3 : 0);
    this.shades?.position.set(0, expr === 'ko' ? -0.2 : 0, expr === 'ko' ? 0.05 : 0);
    const key = `${expr}|${Math.floor(t * 20)}|${damage.toFixed(2)}|${flash.toFixed(1)}`;
    if (key === this.lastKey) return;
    this.lastKey = key;
    this.skins[1].emissive.setScalar(flash * 0.6);
    const c = (this.tex.image as HTMLCanvasElement).getContext('2d');
    if (!c) return;
    const f = this.look.face;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = bodyTone(f.skin).base;
    c.fillRect(0, 0, 512, 608);
    c.setTransform(3.2, 0, 0, 3.2, 256, 304);
    drawFace(c, drawnPart(f), { expr, t, damage, flash });
    this.tex.needsUpdate = true;
  }

  /** Colour the whole boxer: tired, hurt. `amount` 0 is normal. */
  tint(colour: THREE.Color, amount: number): void {
    for (const m of [...this.skins, this.faceMat]) m.color.set('#ffffff').lerp(colour, amount);
  }

  /** Call after moving `torso`: seats the head on the neck, shifted by (x, y, z). */
  settle(x = 0, y = 0, z = 0): void {
    const { torso, head, build } = this;
    torso.updateMatrix();
    head.position.set(0, HEAD_Y + build.headUp - build.hip, 0.1).applyMatrix4(torso.matrix);
    head.position.x += x;
    head.position.y += y;
    head.position.z += z;
  }

  /** Plant a foot at a position on the mat (`y` is its height); the knee bends to follow. */
  foot(i: 0 | 1, x: number, y: number, z: number, pitch = 0): void {
    const l = this.legs[i] as Leg;
    const b = this.build;
    from.set(l.sign * b.seat[0] * 0.5, -0.04, 0).applyMatrix4(this.torso.matrix);
    end.set(x, y + ANKLE, z);
    pole.set(l.sign * 0.35, 0.1, 1);
    bend(from, end, b.hip * 0.42);
    span(l.upper, from, mid, DOWN);
    // The shin is modelled from the ankle up to the knee.
    span(l.lower, end, mid, UP);
    l.foot.position.copy(end);
    l.foot.quaternion.setFromEuler(euler.set(pitch, l.sign * 0.32, 0));
    // Cloth hangs between straight down and the thigh, and goes all the way with a raised knee.
    l.trunk.position.copy(from);
    aim.copy(mid).sub(from).normalize();
    turn.setFromUnitVectors(DOWN, aim);
    l.trunk.quaternion.identity().slerp(turn, Math.min(1, 1 + aim.y * 0.45));
    l.trunk.rotateZ(this.hem * 0.9);
  }

  /** Let ribbons and trunks trail behind the movement. `x` is the head's sideways position. */
  dangle(x: number, y: number, dt: number): void {
    this.hem = this.swing.hem.follow(x, dt);
    const sway = this.swing.x.follow(x + y * 0.4, dt);
    this.tails?.rotation.set(0.12 + Math.abs(sway) * 0.7, 0, sway * 2.2);
  }

  /** Pull a glove position back to within `reach` of its shoulder, so no arm is ever stretched. */
  within(i: 0 | 1, p: THREE.Vector3, reach: number): void {
    this.shoulder(i, from);
    p.sub(from).clampLength(0, reach).add(from);
  }

  private shoulder(i: 0 | 1, out: THREE.Vector3): void {
    const b = this.build;
    out.set((i ? 1 : -1) * b.span, b.shoulder - b.hip, 0).applyMatrix4(this.torso.matrix);
  }

  /** Where a glove is now, in world space, for effects that follow it. */
  gloveAt(i: 0 | 1, out: THREE.Vector3): THREE.Vector3 {
    return (this.arms[i] as Arm).glove.getWorldPosition(out);
  }

  /** Put a glove at a position; the arm bends to follow. */
  hand(i: 0 | 1, p: THREE.Vector3, size: number, glow: number): void {
    const a = this.arms[i] as Arm;
    const b = this.build;
    size *= b.gloves;
    a.glove.position.copy(p);
    a.glove.scale.setScalar(size);
    a.glow.material.opacity = glow;
    a.glow.visible = glow > 0.03;
    // Fades from lit leather to a flat, unshaded glow, so a tell shows from any side.
    const hot = Math.min(1, glow * 2.2);
    // The glow leads the fade: an even mix of the two is a muddy brown.
    a.leather.color.setScalar(1 - hot * hot);
    a.leather.emissive.copy(HOT).multiplyScalar(Math.sqrt(hot));
    this.shoulder(i, from);
    dir.copy(p).sub(from).normalize();
    aim.set(0, 0.25, 1);
    a.glove.quaternion.setFromUnitVectors(FORWARD, aim.lerp(dir, 0.45).normalize());
    // The arm ends inside the cuff.
    end
      .set(0, 0, -0.42 * size)
      .applyQuaternion(a.glove.quaternion)
      .add(p);
    pole.set(a.sign * 0.5, -0.9, -0.15);
    bend(from, end, b.reach);
    span(a.upper, from, mid, UP);
    span(a.lower, mid, end, UP);
  }

  /** The guard stance: how a boxer looks before anything has moved them. */
  stand(): void {
    const b = this.build;
    this.settle();
    this.foot(0, -b.stance, 0, -0.14);
    this.foot(1, b.stance, 0, 0.16);
    for (const i of [0, 1] as const)
      this.hand(i, guard.set((i ? 1 : -1) * 0.64, HEAD_Y + b.headUp - 0.84, 0.82), 1, 0);
  }

  dispose(): void {
    disposeTree(this.root);
  }
}
