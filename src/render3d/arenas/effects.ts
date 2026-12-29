import * as THREE from 'three';
import { mulberry32 } from '../../util/math';
import { inQuietZone } from './crowd';
import type { Seat } from './crowd';

const rgb = new THREE.Color();

/** A soft cone of light hanging in the air. */
export interface Beam {
  at: readonly [number, number, number];
  color: string;
  /** Lean in radians, sideways and towards the camera. */
  tilt: readonly [number, number];
  /** How far it sweeps. */
  swing: number;
  length: number;
  width: number;
  power: number;
}

/** All of a venue's beams in one draw call. `move` 0 holds them still. */
export function buildBeams(
  root: THREE.Object3D,
  beams: Beam[],
): (t: number, hype: number, move: number) => void {
  const geo = new THREE.CylinderGeometry(0.12, 1, 1, 24, 1, true).translate(0, -0.5, 0);
  const tint = beams.flatMap((b) => rgb.set(b.color).multiplyScalar(b.power).toArray());
  geo.setAttribute('tint', new THREE.InstancedBufferAttribute(new Float32Array(tint), 3));
  const mesh = new THREE.InstancedMesh(
    geo,
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      vertexShader: `attribute vec3 tint; varying vec3 c; varying float h; varying vec3 n; varying vec3 v;
        void main() {
          h = 1. + position.y; c = tint;
          mat4 m = modelViewMatrix * instanceMatrix;
          n = mat3(m) * vec3(normal.x, 0., normal.z);
          vec4 p = m * vec4(position, 1.); v = -p.xyz; gl_Position = projectionMatrix * p;
        }`,
      fragmentShader: `varying vec3 c; varying float h; varying vec3 n; varying vec3 v;
        void main() {
          float e = pow(abs(dot(normalize(n), normalize(v))), 1.6);
          gl_FragColor = vec4(c, h * e * .3);
        }`,
    }),
    beams.length,
  );
  mesh.frustumCulled = false;
  root.add(mesh);
  const m4 = new THREE.Matrix4();
  const e = new THREE.Euler();
  const q = new THREE.Quaternion();
  const pos = new THREE.Vector3();
  const size = new THREE.Vector3();
  let still = false;
  return (t, hype, move) => {
    if (move < 1 && still) return;
    still = move < 1;
    beams.forEach((b, i) => {
      const a = move < 1 ? 0 : b.swing * (1 + hype * 0.8);
      e.set(
        b.tilt[1] + Math.cos(t * 0.53 + i * 2) * a * 0.5,
        0,
        b.tilt[0] + Math.sin(t * 0.7 + i) * a,
      );
      q.setFromEuler(e);
      m4.compose(pos.set(...b.at), q, size.set(b.width, b.length, b.width));
      mesh.setMatrixAt(i, m4);
    });
    mesh.instanceMatrix.needsUpdate = true;
  };
}

/** Where a kind of particle comes from and how it flies. */
export interface Spray {
  count: number;
  from: readonly (readonly [number, number, number])[];
  /** Random spread around each source. */
  spread: readonly [number, number, number];
  velocity: readonly [number, number, number];
  scatter: number;
  gravity: number;
  /** Air resistance: 0 flies free, 3 floats like paper. */
  drag: number;
  life: number;
  size: number;
  colors: readonly string[];
  alpha: number;
  look: 'spark' | 'puff' | 'paper';
}

/** Tiny things in the air, one draw call per kind, moved entirely by the graphics card. */
function points(
  root: THREE.Object3D,
  look: Spray['look'] | 'flash',
  data: { o: number[]; v: number[]; c: number[]; s: number[] },
  o: { gravity: number; drag: number; life: number; size: number; alpha: number },
) {
  const geo = new THREE.BufferGeometry();
  const set = (name: string, list: number[], k: number): unknown =>
    geo.setAttribute(name, new THREE.BufferAttribute(new Float32Array(list), k));
  set('position', data.o, 3);
  set('vel', data.v, 3);
  set('tint', data.c, 3);
  set('seed', data.s, 1);
  const uni = {
    uT: { value: 0 },
    /** Time of a one-off burst, or below 0 to keep streaming. */
    uB: { value: -1 },
    uA: { value: o.alpha },
    uPx: { value: 400 },
    /** Lifetime, drag, gravity and size. Not baked in, so venues share one shader per look. */
    uK: { value: new THREE.Vector4(o.life, Math.max(o.drag, 0.01), o.gravity, o.size) },
  };
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: look === 'spark' || look === 'flash' ? THREE.AdditiveBlending : THREE.NormalBlending,
    uniforms: uni,
    vertexShader: `uniform float uT; uniform float uB; uniform float uA; uniform float uPx; uniform vec4 uK;
      attribute vec3 vel; attribute vec3 tint; attribute float seed;
      varying vec4 c; varying float r;
      void main() {
        float age = uB < 0. ? fract(uT / uK.x + seed) * uK.x : uT - uB - seed * .5;
        float u = age / uK.x;
        float k = uK.y;
        float d = (1. - exp(-k * age)) / k;
        vec3 p = position + vel * d - vec3(0., uK.z * (age - d) / k, 0.);
        float a = smoothstep(0., .08, u) * (1. - smoothstep(.65, 1., u));
        float grow = 1.;
        ${look === 'paper' ? 'p.x += sin(age * 4. + seed * 40.) * .25;' : ''}
        ${look === 'puff' ? 'grow = .5 + u * 1.5;' : ''}
        ${look === 'flash' ? 'a = age < .12 ? 1. - age / .12 : 0.;' : ''}
        if (u < 0. || u > 1.) a = 0.;
        c = vec4(tint, a * uA); r = age * 7. + seed * 50.;
        vec4 m = modelViewMatrix * vec4(p, 1.);
        gl_Position = a > 0. ? projectionMatrix * m : vec4(2., 2., 2., 1.);
        gl_PointSize = uK.w * grow * uPx * projectionMatrix[1][1] / -m.z;
      }`,
    fragmentShader: `varying vec4 c; varying float r;
      void main() {
        vec2 q = gl_PointCoord - .5;
        float a = c.a;
        ${
          look === 'paper'
            ? 'q = mat2(cos(r * .4), sin(r * .4), -sin(r * .4), cos(r * .4)) * q; if (abs(q.x) > .32 || abs(q.y) > .1 + .22 * abs(cos(r))) discard;'
            : look === 'flash'
              ? 'float s = max(0., 1. - 9. * abs(q.x * q.y) * 8. - length(q) * 2.); a *= s;'
              : `a *= smoothstep(.5, ${look === 'puff' ? '0.' : '.2'}, length(q));`
        }
        gl_FragColor = vec4(c.rgb, a);
        #include <colorspace_fragment>
      }`,
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  const buf = new THREE.Vector2();
  pts.onBeforeRender = (r) => (uni.uPx.value = r.getDrawingBufferSize(buf).y / 2);
  root.add(pts);
  return {
    pts,
    uni,
    /** disposeTree only knows meshes and sprites, so the venue calls this. */
    dispose: () => {
      geo.dispose();
      mat.dispose();
    },
  };
}

export function buildSpray(root: THREE.Object3D, s: Spray) {
  const rnd = mulberry32(s.count);
  const by = (k: number): number => (rnd() - 0.5) * 2 * k;
  const data = { o: [] as number[], v: [] as number[], c: [] as number[], s: [] as number[] };
  for (let i = 0; i < s.count; i++) {
    const [x, y, z] = s.from[i % s.from.length] as readonly [number, number, number];
    data.o.push(x + by(s.spread[0]), y + by(s.spread[1]), z + by(s.spread[2]));
    data.v.push(...s.velocity.map((v) => v + by(s.scatter)));
    data.c.push(...rgb.set(s.colors[i % s.colors.length] as string).toArray());
    data.s.push(rnd());
  }
  return points(root, s.look, data, s);
}

/**
 * Small camera flashes in the stands once the crowd is excited. Twenty of them, each firing for a
 * tenth of a second every eight seconds: two or three tiny sparkles a second in the whole hall.
 */
export function buildFlashes(root: THREE.Object3D, seats: Seat[]) {
  const rnd = mulberry32(21);
  const free = seats.filter((s) => !inQuietZone(s.x, s.z));
  const data = { o: [] as number[], v: [] as number[], c: [] as number[], s: [] as number[] };
  for (let i = 0; i < 20 && free.length; i++) {
    const s = free[Math.floor(rnd() * free.length)] as Seat;
    data.o.push(s.x * 0.97, s.y + 2.3, s.z * 0.97);
    data.v.push(0, 0, 0);
    data.c.push(1, 0.97, 0.88);
    data.s.push(i / 20);
  }
  return points(root, 'flash', data, { gravity: 0, drag: 0, life: 8, size: 1.1, alpha: 0.9 });
}
