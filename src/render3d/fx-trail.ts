import * as THREE from 'three';
import { P } from '../sim/state';
import { clamp } from '../util/math';
import { DODGE, YOU_Z } from './layout';

const STEPS = 14;
/** How long a punch takes, out and back, in sim seconds. */
const PUNCH = 0.26;
/** Your boxer's size, and where its right glove rests when guarding. */
const SIZE = 0.66;
const GUARD = { x: 0.72 * SIZE, y: 2.75 * SIZE, z: YOU_Z - 0.8 * SIZE };

/** A golden ribbon behind the star punch, worked out from the path the glove takes. */
export class Trail {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private pos = new Float32Array(STEPS * 2 * 3);
  private a = new THREE.Vector3();
  private b = new THREE.Vector3();
  private p = new THREE.Vector3();
  private side = new THREE.Vector3();

  constructor() {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute(
      'position',
      new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage),
    );
    const col = new Float32Array(STEPS * 2 * 4);
    const index: number[] = [];
    const tail = new THREE.Color('#ff7a1a');
    const tip = new THREE.Color('#ffe45c');
    for (let i = 0; i < STEPS; i++) {
      const k = i / (STEPS - 1);
      tail
        .clone()
        .lerp(tip, k * k)
        .toArray(col, i * 8);
      tail
        .clone()
        .lerp(tip, k * k)
        .toArray(col, i * 8 + 4);
      col[i * 8 + 3] = col[i * 8 + 7] = 0.95 * Math.sqrt(k);
      if (i) index.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 4));
    geo.setIndex(index);
    this.mesh = new THREE.Mesh(
      geo,
      new THREE.MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 4;
    this.mesh.visible = false;
  }

  /** `target` is the rival's head. */
  update(target: THREE.Vector3, cam: THREE.Camera, calm: boolean): void {
    const punch = P.punch;
    const show = !calm && !!punch?.big && punch.t < PUNCH;
    this.mesh.visible = show;
    if (!show) return;
    const t = clamp(punch.t / PUNCH, 0, 1);
    const reach = (u: number): number => Math.sin(Math.PI * clamp(u, 0, 0.5));
    // Once the glove is on its way back the tail catches up with where it landed.
    const head = reach(t);
    const end = reach(Math.max(0, t - 0.4));
    this.a.set(P.x * DODGE + punch.hand * GUARD.x, GUARD.y, GUARD.z);
    this.b.copy(target).add(this.p.set(punch.hand * 0.25, -0.15, 0.85));
    this.side.subVectors(this.b, this.a).normalize();
    this.side.cross(this.p.subVectors(cam.position, this.b)).normalize();
    for (let i = 0; i < STEPS; i++) {
      const k = i / (STEPS - 1);
      const u = end + (head - end) * k;
      // A hook: the path bows out to the side of the punching hand and meets the glove.
      this.p.lerpVectors(this.a, this.b, u);
      this.p.x += punch.hand * Math.sin(Math.PI * (u / Math.max(head, 0.01))) * 0.6;
      const w = 0.62 * k;
      for (let s = 0; s < 2; s++) {
        const o = (i * 2 + s) * 3;
        const d = s ? w : -w;
        this.pos[o] = this.p.x + this.side.x * d;
        this.pos[o + 1] = this.p.y + this.side.y * d;
        this.pos[o + 2] = this.p.z + this.side.z * d;
      }
    }
    (this.mesh.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
  }
}
