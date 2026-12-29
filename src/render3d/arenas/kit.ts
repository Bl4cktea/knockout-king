import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { canvasTexture, part, toon } from '../toon';

/** Height of the hall floor. The ring mat is at 0. */
export const FLOOR = -1.5;

/** Painting order of walls and floors: last, so nothing is painted that something else covers. */
export const BEHIND = 2;

type Turn = readonly [number, number, number];
type XYZ = readonly [number, number, number];

const UP = new THREE.Vector3(0, 1, 0);

/**
 * Collects simple shapes and welds them into one mesh with painted-on colours, so a whole set of
 * furniture costs one draw call (two with its outline).
 */
export class Kit {
  private geos: THREE.BufferGeometry[] = [];
  private m = new THREE.Matrix4();
  private e = new THREE.Euler();
  private q = new THREE.Quaternion();
  private c = new THREE.Color();

  private push(geo: THREE.BufferGeometry, color: THREE.ColorRepresentation): this {
    this.c.set(color);
    const n = geo.getAttribute('position').count;
    const cols = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) this.c.toArray(cols, i * 3);
    geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    geo.deleteAttribute('uv');
    this.geos.push(geo);
    return this;
  }

  /** The kit takes ownership of `geo`. */
  add(
    geo: THREE.BufferGeometry,
    color: THREE.ColorRepresentation,
    [x, y, z]: XYZ,
    turn: Turn = [0, 0, 0],
    size: XYZ = [1, 1, 1],
  ): this {
    this.q.setFromEuler(this.e.set(...turn));
    this.m.compose(new THREE.Vector3(x, y, z), this.q, new THREE.Vector3(...size));
    return this.push(geo.applyMatrix4(this.m), color);
  }

  box(color: THREE.ColorRepresentation, size: XYZ, at: XYZ, turn?: Turn): this {
    return this.add(new THREE.BoxGeometry(...size), color, at, turn);
  }

  ball(color: THREE.ColorRepresentation, r: number, at: XYZ, size?: XYZ): this {
    return this.add(
      new THREE.SphereGeometry(r, r > 0.4 ? 14 : 10, r > 0.4 ? 10 : 7),
      color,
      at,
      undefined,
      size,
    );
  }

  /** Upright cylinder; `top` and `bottom` are its radii. */
  can(
    color: THREE.ColorRepresentation,
    top: number,
    bottom: number,
    h: number,
    at: XYZ,
    turn?: Turn,
  ): this {
    return this.add(
      new THREE.CylinderGeometry(top, bottom, h, Math.max(top, bottom) > 0.4 ? 14 : 10),
      color,
      at,
      turn,
    );
  }

  /** Straight bar between two points. */
  bar(
    color: THREE.ColorRepresentation,
    r: number,
    from: XYZ,
    to: XYZ,
    sides = 6,
    open = false,
  ): this {
    const a = new THREE.Vector3(...from);
    const d = new THREE.Vector3(...to).sub(a);
    const len = d.length();
    const geo = new THREE.CylinderGeometry(r, r, len, sides, 1, open);
    this.q.setFromUnitVectors(UP, d.normalize());
    this.m.compose(a.addScaledVector(d, len / 2), this.q, new THREE.Vector3(1, 1, 1));
    return this.push(geo.applyMatrix4(this.m), color);
  }

  /** Bars joining a list of points, for neon tubes and rails. */
  path(color: THREE.ColorRepresentation, r: number, points: XYZ[], closed = false): this {
    const n = points.length;
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const a = points[i] as XYZ;
      const b = points[(i + 1) % n] as XYZ;
      this.bar(color, r, a, b, 5, true).add(new THREE.SphereGeometry(r, 5, 3), color, a);
    }
    return this;
  }

  /** Weld everything added so far into one mesh. `glow` ignores the lights, for neon and lamps. */
  build(parent: THREE.Object3D, { outline = true, glow = false, shadow = false } = {}): THREE.Mesh {
    const geo = mergeGeometries(this.geos);
    for (const g of this.geos) g.dispose();
    this.geos = [];
    const mat = glow
      ? new THREE.MeshBasicMaterial({ vertexColors: true, fog: false })
      : toon('#ffffff', { vertexColors: true, fog: false });
    const mesh = part(geo, mat, parent, 0, 0, 0, outline && !glow);
    mesh.castShadow = shadow;
    return mesh;
  }
}

/** A picture hung in the scene with its own light painted in. */
export function picture(tex: THREE.Texture, side: THREE.Side = THREE.FrontSide): THREE.Material {
  return new THREE.MeshBasicMaterial({ map: tex, side, fog: false });
}

/** Draws a wall in world units: x from its left edge, y up from the floor. */
export type WallPainter = (c: CanvasRenderingContext2D, w: number, h: number) => void;

export function wallTexture(w: number, h: number, paint: WallPainter): THREE.CanvasTexture {
  const px = 1024 / w;
  return canvasTexture(1024, Math.round(h * px), (c) => {
    c.setTransform(px, 0, 0, -px, 0, h * px);
    paint(c, w, h);
  });
}

/** Text for a flipped wall canvas. */
export function wallText(
  c: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  size: number,
  color: string,
  turn = 0,
): void {
  c.save();
  c.translate(x, y);
  c.scale(size / 100, -size / 100);
  c.rotate(turn);
  c.font = '900 100px system-ui,sans-serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillStyle = color;
  c.fillText(text, 0, 0);
  c.restore();
}

export interface Room {
  /** Half width, back wall z, front wall z and ceiling height above the floor. */
  half: number;
  back: number;
  front: number;
  height: number;
  /** Front and back share a painting, and so do the sides. */
  backWall: WallPainter;
  sideWall: WallPainter;
  floor: (c: CanvasRenderingContext2D, size: number) => void;
  /** How often the floor picture repeats. */
  tiles: number;
  ceiling: string;
}

/** A closed box around the ring, so no camera angle ever finds an empty void. */
export function buildRoom(root: THREE.Object3D, r: Room): void {
  const { half, back, front, height } = r;
  const depth = front - back;
  const mid = (front + back) / 2;
  const plane = (w: number, h: number, mat: THREE.Material, at: XYZ, turn: Turn): void => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    m.position.set(...at);
    m.rotation.set(...turn);
    m.renderOrder = BEHIND;
    root.add(m);
  };
  const y = FLOOR + height / 2;
  const ends = picture(wallTexture(half * 2, height, r.backWall));
  const sides = picture(wallTexture(depth, height, r.sideWall));
  const turn = Math.PI / 2;
  plane(half * 2, height, ends, [0, y, back], [0, 0, 0]);
  plane(half * 2, height, ends, [0, y, front], [0, Math.PI, 0]);
  plane(depth, height, sides, [-half, y, mid], [0, turn, 0]);
  plane(depth, height, sides, [half, y, mid], [0, -turn, 0]);
  const tex = canvasTexture(512, 512, (c) => r.floor(c, 512));
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(r.tiles, r.tiles);
  plane(half * 2, depth, picture(tex), [0, FLOOR, mid], [-turn, 0, 0]);
  const lid = new THREE.MeshBasicMaterial({ color: r.ceiling, fog: false });
  plane(half * 2, depth, lid, [0, FLOOR + height, mid], [turn, 0, 0]);
}

/** Lights for a venue. A near-white key keeps every skin tone natural; colour belongs in the rims. */
export interface Lights {
  sky: string;
  ground: string;
  fill: number;
  key: string;
  power: number;
  rims: [color: string, power: number, x: number, y: number, z: number][];
}

/** Every venue has this many rim lights, so all of them can share the same compiled shaders. */
const RIMS = 2;

export function buildLights(root: THREE.Object3D, l: Lights, shadow: number): void {
  root.add(new THREE.HemisphereLight(l.sky, l.ground, l.fill));
  const key = new THREE.DirectionalLight(l.key, l.power);
  key.position.set(3.5, 9, 6.5);
  key.target.position.set(0, 1, 0.5);
  key.castShadow = shadow > 0;
  key.shadow.mapSize.set(shadow || 1, shadow || 1);
  Object.assign(key.shadow.camera, { left: -6, right: 6, top: 7, bottom: -6, far: 25 });
  key.shadow.camera.updateProjectionMatrix();
  root.add(key, key.target);
  const none: Lights['rims'][number] = ['#000000', 0, 0, 1, 0];
  for (let i = 0; i < RIMS; i++) {
    const [color, power, x, y, z] = l.rims[i] ?? none;
    const rim = new THREE.DirectionalLight(color, power);
    rim.position.set(x, y, z);
    root.add(rim);
  }
}
