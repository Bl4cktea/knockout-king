import * as THREE from 'three';
import { PIC } from './fx-atlas';
import type { Pic } from './fx-atlas';

/** How a sprite is placed. */
export const SPACE = {
  /** Facing the camera, in the world. */
  world: 0,
  /** The same, but never hidden behind anything. */
  front: 1,
  /** Fixed to the screen: x and y run from -1 to 1, sizes are in half screen heights. */
  screen: 2,
  /** Lying on the mat. */
  floor: 3,
} as const;

export interface Sprite {
  pic: Pic;
  space: (typeof SPACE)[keyof typeof SPACE];
  /** Seconds to live, and to wait before appearing. */
  life: number;
  wait: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  gravity: number;
  /** How fast it slows down, per second. */
  drag: number;
  w: number;
  h: number;
  /** Size at the end of its life, as a multiple of the start. */
  grow: number;
  /** Snap up to size with a little overshoot instead of just appearing. */
  pop: boolean;
  rot: number;
  spin: number;
  color: THREE.ColorRepresentation;
  alpha: number;
}

const REST: Sprite = {
  pic: PIC.star,
  space: SPACE.world,
  life: 0.4,
  wait: 0,
  x: 0,
  y: 0,
  z: 0,
  vx: 0,
  vy: 0,
  vz: 0,
  gravity: 0,
  drag: 0,
  w: 1,
  h: 1,
  grow: 1,
  pop: false,
  rot: 0,
  spin: 0,
  color: '#ffffff',
  alpha: 1,
};

/** Painting order, back to front. */
const LAYERS: readonly Pic[] = [
  PIC.glow,
  PIC.ghost,
  PIC.streak,
  PIC.puff,
  PIC.ring,
  PIC.burst,
  PIC.shield,
  PIC.drop,
  PIC.star,
];

const VERTEX = `
attribute vec4 aPos;
attribute vec4 aBox;
attribute vec4 aTint;
varying vec2 vUv2;
varying vec4 vTint;
void main() {
  float s = sin(aBox.z), k = cos(aBox.z);
  vec2 p = position.xy * aBox.xy;
  vec2 q = vec2(p.x * k - p.y * s, p.x * s + p.y * k);
  vUv2 = vec2(mod(aBox.w, 3.) + .5 + position.x, 3. - floor(aBox.w / 3.) - .5 + position.y) / 3.;
  vTint = aTint;
  if (aPos.w < 1.5) {
    vec4 v = viewMatrix * vec4(aPos.xyz, 1.);
    v.xy += q;
    gl_Position = projectionMatrix * v;
    if (aPos.w > .5) gl_Position.z = -.98 * gl_Position.w;
  } else if (aPos.w < 2.5) {
    float squeeze = projectionMatrix[0][0] / projectionMatrix[1][1];
    gl_Position = vec4(aPos.x + q.x * squeeze, aPos.y + q.y, -.98, 1.);
  } else {
    gl_Position = projectionMatrix * viewMatrix * vec4(aPos.xyz + vec3(q.x, 0., -q.y), 1.);
  }
}`;
const FRAGMENT = `
uniform sampler2D uMap;
varying vec2 vUv2;
varying vec4 vTint;
void main() {
  vec4 t = texture2D(uMap, vUv2);
  gl_FragColor = vec4(vTint.rgb * t.r + vec3(t.g), t.a * vTint.a);
  #include <colorspace_fragment>
}`;

const tint = new THREE.Color();

/** A fixed pool of comic sprites, drawn together in one call (and none when nothing is showing). */
export class Sprites {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private pool: { s: Sprite; age: number; r: number; g: number; b: number }[];
  private next = 0;
  private aPos: THREE.InstancedBufferAttribute;
  private aBox: THREE.InstancedBufferAttribute;
  private aTint: THREE.InstancedBufferAttribute;

  constructor(
    private map: THREE.Texture,
    size = 96,
  ) {
    this.pool = Array.from({ length: size }, () => ({
      s: { ...REST },
      age: Infinity,
      r: 1,
      g: 1,
      b: 1,
    }));
    const geo = new THREE.InstancedBufferGeometry();
    const quad = new THREE.PlaneGeometry(1, 1);
    geo.index = quad.index;
    geo.setAttribute('position', quad.getAttribute('position'));
    const attr = (): THREE.InstancedBufferAttribute =>
      new THREE.InstancedBufferAttribute(new Float32Array(size * 4), 4).setUsage(
        THREE.DynamicDrawUsage,
      );
    geo.setAttribute('aPos', (this.aPos = attr()));
    geo.setAttribute('aBox', (this.aBox = attr()));
    geo.setAttribute('aTint', (this.aTint = attr()));
    geo.instanceCount = 0;
    this.mesh = new THREE.Mesh(
      geo,
      new THREE.ShaderMaterial({
        uniforms: { uMap: { value: map } },
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        transparent: true,
        depthWrite: false,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5; // after the arena's light beams
    this.mesh.visible = false;
  }

  /** How many are showing or waiting to. */
  get active(): number {
    let n = 0;
    for (const p of this.pool) if (p.age < p.s.life) n++;
    return n;
  }

  /** Show a sprite. When the pool is full, the oldest one makes way. */
  add(s: Partial<Sprite>): void {
    const p = this.pool[this.next];
    if (!p) return;
    this.next = (this.next + 1) % this.pool.length;
    Object.assign(p.s, REST, s);
    p.age = -p.s.wait;
    tint.set(p.s.color);
    p.r = tint.r;
    p.g = tint.g;
    p.b = tint.b;
  }

  clear(): void {
    for (const p of this.pool) p.age = Infinity;
    this.mesh.visible = false;
  }

  update(dt: number): void {
    for (const p of this.pool) {
      const { s } = p;
      if (p.age >= s.life) continue;
      p.age += dt;
      if (p.age < 0) continue;
      const slow = Math.exp(-s.drag * dt);
      s.vx *= slow;
      s.vy = s.vy * slow - s.gravity * dt;
      s.vz *= slow;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.z += s.vz * dt;
      s.rot += s.spin * dt;
      if (s.gravity && s.space === SPACE.world && s.y < 0) p.age = s.life;
    }
    let n = 0;
    for (const pic of LAYERS) {
      for (const p of this.pool) {
        const { s } = p;
        if (s.pic !== pic || p.age < 0 || p.age >= s.life) continue;
        const k = p.age / s.life;
        let size = 1 + (s.grow - 1) * (1 - (1 - k) ** 2);
        if (s.pop && k < 0.3) size *= 0.5 + 0.62 * Math.sin((k / 0.3) * 2.2);
        this.aPos.setXYZW(n, s.x, s.y, s.z, s.space);
        this.aBox.setXYZW(n, s.w * size, s.h * size, s.rot, s.pic);
        this.aTint.setXYZW(n, p.r, p.g, p.b, s.alpha * Math.min(1, (1 - k) * 2));
        n++;
      }
    }
    this.mesh.visible = n > 0;
    this.mesh.geometry.instanceCount = n;
    if (n) this.aPos.needsUpdate = this.aBox.needsUpdate = this.aTint.needsUpdate = true;
  }

  dispose(): void {
    this.map.dispose();
  }
}
