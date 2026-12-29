import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RING_Z as CZ } from '../layout';
import { at, mulberry32 } from '../../util/math';
import { canvasTexture, toon } from '../toon';
import { FLOOR } from './kit';

export interface Seat {
  x: number;
  /** Where the feet are. */
  y: number;
  z: number;
  row: number;
}

/**
 * The part of the hall straight behind the rival, seen from the fight camera. Attack warnings show
 * here, so spectators in it are darker and carry nothing bright.
 */
export function inQuietZone(x: number, z: number): boolean {
  const depth = 7.7 - z;
  return depth > 9 && Math.abs(x) < depth * 0.34;
}

const jitter = (rnd: () => number, by: number): number => (rnd() - 0.5) * by;

/** Rows of a bowl around the ring, each one `rise` higher than the last. */
export function bowlSeats(
  rows: number,
  o: { r: number; gap: number; rise: number; width: number; fill?: number },
): Seat[] {
  const rnd = mulberry32(7);
  const out: Seat[] = [];
  for (let row = 0; row < rows; row++) {
    const r = o.r + row * o.gap;
    const n = Math.floor((Math.PI * 2 * r) / o.width);
    for (let i = 0; i < n; i++) {
      if (rnd() > (o.fill ?? 0.97)) continue;
      const a = ((i + (row % 2) * 0.5 + jitter(rnd, 0.3)) / n) * Math.PI * 2;
      out.push({ x: Math.cos(a) * r, y: FLOOR + row * o.rise, z: CZ + Math.sin(a) * r, row });
    }
  }
  return out;
}

/** Straight rows on all four sides of the ring, for halls without a stand. */
export function squareSeats(
  rows: number,
  o: { r: number; gap: number; rise: number; width: number; fill: number },
): Seat[] {
  const rnd = mulberry32(11);
  const out: Seat[] = [];
  for (let row = 0; row < rows; row++) {
    const r = o.r + row * o.gap;
    const n = Math.floor((r * 2) / o.width);
    for (let side = 0; side < 4; side++)
      for (let i = 0; i < n; i++) {
        if (rnd() > o.fill) continue;
        const u = ((i + 0.5 + jitter(rnd, 0.35)) / n) * 2 * r - r;
        const [x, z] = [
          [u, -r],
          [r, u],
          [-u, r],
          [-r, -u],
        ][side] as [number, number];
        out.push({ x, y: FLOOR + row * o.rise, z: CZ + z, row });
      }
  }
  return out;
}

export interface CrowdStyle {
  shirts: readonly string[];
  hair: readonly string[];
  /** How brightly the stands are lit, 0..1. */
  light: number;
  size: number;
  /** Everyday movement before anything exciting happens, 0..1. */
  groove: number;
  /** Folding chairs under everyone. */
  chairs?: boolean;
  /** Colours of glow sticks, held by about a third of the crowd. */
  sticks?: readonly string[];
  /** Words on hand-made signs. */
  signs?: readonly string[];
  signColors?: readonly [paper: string, text: string];
}

/** Body parts, told apart in the shader by number. */
const P = { torso: 0, head: 1, hair: 2, armL: 3, armR: 4, eyes: 5, mouth: 6, chair: 7, stick: 8 };

/** One spectator, about 150 triangles, or 110 when not `fine`: they are an inch tall at most and there are hundreds. */
function personGeometry(chairs: boolean, sticks: boolean, fine: boolean): THREE.BufferGeometry {
  const geos: THREE.BufferGeometry[] = [];
  const n = fine ? 7 : 6;
  const add = (g: THREE.BufferGeometry, id: number, x = 0, y = 0, z = 0): void => {
    g.translate(x, y, z);
    g.deleteAttribute('uv');
    const ids = new Float32Array(g.getAttribute('position').count).fill(id);
    g.setAttribute('part', new THREE.BufferAttribute(ids, 1));
    geos.push(g);
  };
  add(new THREE.CylinderGeometry(0.4, 0.3, 1.15, n, 2, true), P.torso, 0, 0.62);
  add(new THREE.SphereGeometry(0.4, n, 2, 0, Math.PI * 2, 0, Math.PI / 2), P.torso, 0, 1.18);
  add(new THREE.SphereGeometry(0.36, n, fine ? 5 : 4), P.head, 0, 1.78);
  add(new THREE.SphereGeometry(0.4, n, 2, 0, Math.PI * 2, 0, 1.45), P.hair, 0, 1.8, -0.05);
  for (const s of [-1, 1]) {
    const arm = fine
      ? new THREE.BoxGeometry(0.19, 0.85, 0.19)
      : new THREE.CylinderGeometry(0.12, 0.12, 0.85, 3, 1, true);
    add(arm, s < 0 ? P.armL : P.armR, s * 0.44, 0.85);
    add(new THREE.PlaneGeometry(0.075, 0.12), P.eyes, s * 0.12, 1.8, 0.355);
  }
  add(new THREE.PlaneGeometry(0.2, 0.16), P.mouth, 0, 1.63, 0.345);
  if (chairs) {
    add(new THREE.BoxGeometry(0.85, 0.7, 0.07), P.chair, 0, 0.95, -0.42);
    add(new THREE.BoxGeometry(0.85, 0.08, 0.8), P.chair, 0, 0.42, 0);
  }
  if (sticks) add(new THREE.BoxGeometry(0.1, 0.62, 0.1), P.stick, 0.44, 0.2, 0);
  const g = mergeGeometries(geos);
  for (const x of geos) x.dispose();
  return g;
}

/**
 * Shared movement. `who` = (phase, eagerness, hair size, hands full). Speeds never change with the
 * excitement, only distances do: a changing speed would make everyone skip about.
 */
const MOVE = `
  uniform float uT; uniform float uH; uniform float uG;
  attribute vec4 who;
  float eager() { return smoothstep(who.y * .6, who.y * .6 + .4, uH); }
  vec3 bodyMove(float y) {
    float ph = who.x * 6.283;
    float e = eager();
    float hop = abs(sin(uT * (4.2 + who.x * 1.6) + ph));
    float lean = sin(uT * (1.1 + who.x * .7) + ph * 3.) * mix(.05, .16, uG);
    return vec3(lean * y * .5, hop * (e * (.35 + who.x * .4) + uG * .12), 0.);
  }`;

const BODY = `
  vec3 transformed = position;
  float full = who.w;
  float moving = part < 6.5 || part > 7.5 ? 1. : 0.;
  if (part > 1.5 && part < 2.5) transformed = vec3(0., 1.8, -.05) + (transformed - vec3(0., 1.8, -.05)) * who.z;
  if (part > 5.5 && part < 6.5) transformed.y = 1.63 + (transformed.y - 1.63) * mix(.3, 1.3, eager());
  if ((part > 2.5 && part < 4.5) || part > 7.5) {
    float s = sign(transformed.x);
    float up = max(eager() * step(.25, fract(who.x * 7.3 + s * .21)), max(uG * step(.6, who.x) * .85, full * step(0., s)));
    if (full > 1.5) up = 1.;
    float a = s * (.12 + up * (2.75 + sin(uT * (5. + who.x) + who.x * 40. + s) * .28 * (1.2 - step(1.5, full))));
    vec2 piv = vec2(s * .44, 1.2);
    vec2 q = transformed.xy - piv;
    transformed.xy = piv + vec2(q.x * cos(a) - q.y * sin(a), q.x * sin(a) + q.y * cos(a));
    if (part > 7.5 && (full < .5 || full > 1.5)) transformed = vec3(0., 1., 0.);
  }
  transformed += bodyMove(position.y) * moving;`;

const PAINT = `
  vec3 paint = shirt;
  if (part < .5) paint *= position.y < .5 ? .4 : 1.;
  else if (part < 1.5) paint = skin;
  else if (part < 2.5) paint = hair;
  else if (part < 4.5) paint = position.y < .62 ? skin : shirt;
  else if (part < 5.5) paint = skin * .06;
  else if (part < 6.5) paint = skin * vec3(.3, .08, .08);
  else if (part < 7.5) paint = vec3(.13, .14, .16);
  else paint = stick;
  vColor.rgb = paint;`;

const SKINS = ['#e0b48a', '#c79a72', '#a8794c', '#7a4e2c', '#59361c'];
/** The hall is cut like a cake so that slices behind the camera are skipped. */
const SLICES = 20;

export interface Crowd {
  seats: Seat[];
  /** `move` is 1, or less when motion is reduced. */
  update(t: number, hype: number, move: number): void;
  /** Send the back rows home, keeping this share of everyone. */
  keep(share: number): void;
}

export function buildCrowd(
  root: THREE.Object3D,
  seats: Seat[],
  style: CrowdStyle,
  fine = true,
): Crowd {
  const uni = { uT: { value: 0 }, uH: { value: 0 }, uG: { value: 0 } };
  const rnd = mulberry32(3);
  const patch = <M extends THREE.Material>(m: M, head: string, body: string, color = ''): M => {
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, uni);
      s.vertexShader = (head + MOVE + '\n' + s.vertexShader)
        .replace('#include <begin_vertex>', body)
        .replace('#include <color_vertex>', '#include <color_vertex>\n' + color);
    };
    m.customProgramCacheKey = () => head + body;
    return m;
  };

  const signs: { seat: Seat; who: number[]; word: number }[] = [];
  const slices: { seat: Seat; look: number[] }[][] = Array.from({ length: SLICES }, () => []);
  const c = new THREE.Color();
  const pick = (list: readonly string[], k: number, dim: number): number[] =>
    c
      .set(at(list, Math.floor(rnd() * list.length)))
      .multiplyScalar(k * dim)
      .toArray();
  for (const seat of seats) {
    const quiet = inQuietZone(seat.x, seat.z);
    const dim = style.light * (quiet ? 0.62 : 1) * Math.max(0.55, 1 - seat.row * 0.06);
    const roll = rnd();
    let hands = 0;
    if (!quiet && style.signs && roll < 0.05 && signs.length < 16) hands = 2;
    else if (!quiet && style.sticks && roll < 0.4) hands = 1;
    const who = [rnd(), rnd(), rnd() < 0.1 ? 0.2 : 0.94 + rnd() * 0.3, hands];
    if (hands === 2) signs.push({ seat, who, word: signs.length });
    const angle = Math.atan2(seat.z - CZ, seat.x) / (Math.PI * 2) + 1;
    (slices[Math.floor(angle * SLICES) % SLICES] as (typeof slices)[0]).push({
      seat,
      look: [
        ...who,
        ...pick(style.shirts, 1, dim),
        ...pick(SKINS, 0.8, dim),
        ...pick(style.hair, 1, dim),
        ...pick(style.sticks ?? ['#000000'], 1.6, 1),
      ],
    });
  }

  const m4 = new THREE.Matrix4();
  const pos = new THREE.Vector3();
  const q = new THREE.Quaternion();
  const size = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const place = (s: Seat, k: number, tall: number): THREE.Matrix4 =>
    m4.compose(
      pos.set(s.x, s.y, s.z),
      q.setFromAxisAngle(up, Math.atan2(-s.x, CZ - s.z)),
      size.set(style.size * k, style.size * tall, style.size * k),
    );

  const mat = patch(
    toon('#ffffff', { vertexColors: true, fog: false }),
    'attribute float part; attribute vec3 shirt; attribute vec3 skin; attribute vec3 hair; attribute vec3 stick;',
    BODY,
    PAINT,
  );
  const base = personGeometry(!!style.chairs, !!style.sticks, fine);
  // The colour comes from the shader above; this only switches colouring on.
  const n = base.getAttribute('position').count;
  base.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(n * 3), 3, true));
  const layout: [string, number][] = [
    ['who', 4],
    ['shirt', 3],
    ['skin', 3],
    ['hair', 3],
    ['stick', 3],
  ];
  const stands: { mesh: THREE.InstancedMesh; all: number }[] = [];
  for (const people of slices) {
    if (!people.length) continue;
    const geo = base.clone();
    let from = 0;
    for (const [name, k] of layout) {
      const data = people.flatMap((p) => p.look.slice(from, from + k));
      geo.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(data), k));
      from += k;
    }
    const mesh = new THREE.InstancedMesh(geo, mat, people.length);
    people.forEach((p, i) =>
      mesh.setMatrixAt(i, place(p.seat, 0.86 + rnd() * 0.4, 0.86 + rnd() * 0.28)),
    );
    mesh.computeBoundingSphere();
    if (mesh.boundingSphere) mesh.boundingSphere.radius += 1.5; // room to jump
    stands.push({ mesh, all: people.length }); // front rows come first
    mesh.renderOrder = 1; // after the ring, which hides many of them
    root.add(mesh);
  }
  base.dispose();

  if (signs.length && style.signs) {
    const words = style.signs;
    const [paper, ink] = style.signColors ?? ['#a89a78', '#3a2030'];
    const tex = canvasTexture(512, 512, (g) => {
      for (let i = 0; i < 8; i++) {
        g.setTransform(1, 0, 0, 1, (i % 2) * 256, Math.floor(i / 2) * 128);
        g.fillStyle = i % 3 === 1 ? ink : paper;
        g.fillRect(0, 0, 256, 128);
        g.fillStyle = i % 3 === 1 ? paper : ink;
        g.translate(128, 66);
        g.rotate(((i % 5) - 2) * 0.03);
        g.font = '900 62px "Comic Sans MS",system-ui,sans-serif';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(at(words, i), 0, 0, 230);
      }
    });
    const geo = new THREE.PlaneGeometry(1.5, 0.75).translate(0, 2.55, 0.12);
    geo.setAttribute(
      'who',
      new THREE.InstancedBufferAttribute(new Float32Array(signs.flatMap((s) => s.who)), 4),
    );
    geo.setAttribute(
      'tile',
      new THREE.InstancedBufferAttribute(
        new Float32Array(
          signs.flatMap((s) => [(s.word % 2) / 2, 0.75 - (Math.floor(s.word / 2) % 4) / 4]),
        ),
        2,
      ),
    );
    const m = patch(
      new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide, fog: false }),
      'attribute vec2 tile;',
      `vec3 transformed = position + bodyMove(position.y);
       transformed.xy += vec2(position.y - 2.55) * vec2(-.12, 0.) * sin(who.x * 90.);
       vMapUv = uv * vec2(.5, .25) + tile;`,
    );
    const mesh = new THREE.InstancedMesh(geo, m, signs.length);
    signs.forEach((s, i) => mesh.setMatrixAt(i, place(s.seat, 1, 1)));
    mesh.renderOrder = 1;
    root.add(mesh);
  }

  return {
    seats,
    update(t, hype, move) {
      uni.uT.value = t;
      uni.uH.value = hype;
      uni.uG.value = style.groove * move;
    },
    keep(share) {
      for (const { mesh, all } of stands) mesh.count = Math.ceil(all * Math.min(1, share));
    },
  };
}
