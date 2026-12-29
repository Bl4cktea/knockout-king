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
import { bake, cord, fuse, lump, paint, withDetail } from './boxer-mesh';
import { Moods, Trail } from './boxer-motion';
import { Rig } from './boxer-rig';
import { buildHair, headGeometry, headWidth, onHead } from './head';
import { HEAD_Y } from './layout';
import { canvasTexture, disposeTree, glowSprite, part, toon } from './toon';

interface Limb {
  sign: number;
  upper: THREE.Object3D;
  lower: THREE.Object3D;
}
interface Arm extends Limb {
  glove: THREE.Mesh;
  glow: THREE.Sprite;
  leather: THREE.MeshToonMaterial;
}
interface Leg extends Limb {
  foot: THREE.Object3D;
  /** This side's leg of the trunks, hanging loosely round the thigh. */
  trunk: THREE.Object3D;
}

const HOT = new THREE.Color('#ffa51f');
const UP = new THREE.Vector3(0, 1, 0);
const DOWN = new THREE.Vector3(0, -1, 0);
const FORWARD = new THREE.Vector3(0, 0, 1);
const ANKLE = 0.24;
const FACE_W = 512;
const FACE_H = 608;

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
function span(m: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3, along: THREE.Vector3): void {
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
 * A cartoon boxer built from simple shapes, wearing the game's own drawn face. The pieces hang on
 * bare pivots and are drawn together by a Rig; only the gloves, which glow, are meshes of their own. Order when posing: `torso`, then `settle`, then `foot`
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
  belt: THREE.Mesh | null = null;
  /** Where this boxer's punches are aimed, in world space. */
  readonly mark = new THREE.Vector3(0, HEAD_Y, 0);
  private arms: Arm[] = [];
  private legs: Leg[] = [];
  private tails: THREE.Object3D | null = null;
  private shades: THREE.Object3D | null = null;
  private rig = new Rig();
  private tex!: THREE.CanvasTexture;
  private lastKey = '';
  /** Body, and head: apart so a hit can flash the head alone. */
  private skins!: readonly [THREE.MeshToonMaterial, THREE.MeshToonMaterial];
  private faceMat!: THREE.MeshToonMaterial;
  private hem = 0;
  private swing = { x: new Trail(130, 11, 0.5), hem: new Trail(220, 13, 0.3) };

  /**
   * `build` is a fighter id, or 'player'. It sets the body; the look sets face, hair and kit.
   * `detail` scales how finely it is modelled and `faceSize` how sharply its face is drawn, 1
   * being for close-ups.
   */
  constructor(
    private look: Look,
    build?: string,
    detail = 1,
    private faceSize = 1,
  ) {
    this.build = buildFor(build);
    withDetail(detail, () => this.make(look, build));
  }

  private make(look: Look, build?: string): void {
    const f = look.face;
    const { build: b, rig } = this;
    const tone = bodyTone(f.skin);
    const mat = toon('#ffffff', { vertexColors: true });
    const headMat = toon('#ffffff', { vertexColors: true });
    this.skins = [mat, headMat];
    const { root, torso, head } = this;
    root.add(torso, head);
    torso.position.y = b.hip;
    rig.add(body.buildTorso(b, look, tone), mat, torso);
    if (build === 'champ') {
      // Paint of its own: the rig's paint only works on pieces that the rig moves.
      this.belt = bake(body.buildBelt(b), toon('#ffffff', { vertexColors: true }), torso);
      this.belt.visible = false;
    }

    // Left and right legs are mirror images only in their trunks, so the rest is shared.
    const piece = (tree: THREE.Object3D): THREE.Object3D => {
      const bone = rig.bone(root);
      rig.add(tree, mat, bone);
      return bone;
    };
    for (const sign of [-1, 1]) {
      this.legs.push({
        sign,
        upper: piece(body.buildThigh(b, tone)),
        lower: piece(body.buildShin(b, look, tone)),
        foot: piece(body.buildFoot(b, look)),
        trunk: piece(body.buildTrunkLeg(b, look, sign)),
      });
      const leather = toon('#ffffff', { vertexColors: true });
      const fist = body.buildGlove(look, sign);
      const glove = bake(fist, leather, root, false);
      const line = fuse(fist).hull;
      if (line) rig.outline(line, glove);
      const glow = glowSprite('#ffc93d');
      glow.scale.setScalar(2.6);
      glove.add(glow);
      this.arms.push({
        sign,
        upper: piece(body.buildUpperArm(b, tone)),
        lower: piece(body.buildForearm(b, tone)),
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
    this.tex = canvasTexture(FACE_W * this.faceSize, FACE_H * this.faceSize);
    this.faceMat = toon('#ffffff', { map: this.tex });
    part(face, this.faceMat, head, 0, 0, 0, false).castShadow = false;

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
    rig.add(kit, headMat, head);
    rig.outline(this.hull(skull), head);
    if (f.extras & EXTRA.headband) this.tails = this.hang(buildTails(f), headMat);
    if (f.extras & EXTRA.shades) this.shades = this.hang(buildShades(f), headMat);
    rig.build(root);
    this.layer(-1);
    this.stand();
  }

  /**
   * Painting order. Boxers go before the hall, nearest first, so that nothing is painted where
   * something else will cover it.
   */
  layer(order: number): void {
    this.root.traverse((o) => {
      if (o instanceof THREE.Group) o.renderOrder = order;
    });
  }

  /** The whole head's outline, without the extras an outline has no use for. */
  private hull(skull: THREE.BufferGeometry): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', skull.getAttribute('position'));
    g.setAttribute('normal', skull.getAttribute('normal'));
    return g.setIndex(skull.getIndex());
  }

  /** A baked piece on the head that keeps a pivot of its own. */
  private hang(g: THREE.Group, mat: THREE.Material): THREE.Object3D {
    const pivot = this.rig.bone(this.head);
    pivot.position.copy(g.position);
    g.position.set(0, 0, 0);
    this.rig.add(g, mat, pivot);
    return pivot;
  }

  /**
   * Redraw the face with the game's own code: expressions, blinking and bruises included. A change
   * shows at once; movement within an expression is redrawn `rate` times a second.
   */
  face(expr: Expr, t: number, damage: number, flash: number, rate = 15): void {
    // Glasses get knocked crooked by a punch and slide off the eyes for a knockout.
    this.shades?.rotation.set(0, 0, expr === 'hit' ? 0.16 : expr === 'ko' ? -0.3 : 0);
    this.shades?.position.set(0, expr === 'ko' ? -0.2 : 0, expr === 'ko' ? 0.05 : 0);
    const key = `${expr}|${Math.floor(t * rate)}|${damage.toFixed(2)}|${flash.toFixed(1)}`;
    if (key === this.lastKey) return;
    this.lastKey = key;
    this.skins[1].emissive.setScalar(flash * 0.6);
    const c = (this.tex.image as HTMLCanvasElement).getContext('2d');
    if (!c) return;
    const f = this.look.face;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = bodyTone(f.skin).base;
    const k = this.faceSize;
    c.fillRect(0, 0, FACE_W * k, FACE_H * k);
    c.setTransform(3.2 * k, 0, 0, 3.2 * k, (FACE_W / 2) * k, (FACE_H / 2) * k);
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
