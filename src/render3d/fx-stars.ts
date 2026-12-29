import * as THREE from 'three';
import { toon } from './toon';

const FLYING = 10;
const DIZZY = 5;
const LIFE = 1.1;

function starGeometry(): THREE.BufferGeometry {
  const points = Array.from({ length: 10 }, (_, i) => {
    const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
    const r = i % 2 ? 0.075 : 0.16;
    return new THREE.Vector2(Math.cos(a) * r, Math.sin(a) * r);
  });
  return new THREE.ExtrudeGeometry(new THREE.Shape(points), {
    depth: 0.05,
    bevelThickness: 0.02,
    bevelSize: 0.02,
    bevelSegments: 1,
  }).center();
}

/** Chunky gold stars: knocked loose by big punches, and circling a floored rival's head. */
export class Stars {
  readonly root = new THREE.Group();
  private mesh: THREE.InstancedMesh;
  private ink: THREE.InstancedMesh;
  private flying = Array.from({ length: FLYING }, () => ({
    age: LIFE,
    p: new THREE.Vector3(),
    v: new THREE.Vector3(),
    spin: 0,
  }));
  private next = 0;
  private dizzy = 0;
  private o = new THREE.Object3D();
  private centre = new THREE.Vector3();

  constructor() {
    const geo = starGeometry();
    const n = FLYING + DIZZY;
    this.mesh = new THREE.InstancedMesh(
      geo,
      toon('#ffd23f', { emissive: '#7a4a00', emissiveIntensity: 0.6 }),
      n,
    );
    const ink = new THREE.MeshBasicMaterial({ color: '#1a0a0a', side: THREE.BackSide });
    ink.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace(
        '#include <begin_vertex>',
        'vec3 transformed = position * 1.24;',
      );
    };
    this.ink = new THREE.InstancedMesh(geo, ink, n);
    this.ink.instanceMatrix = this.mesh.instanceMatrix;
    this.mesh.frustumCulled = this.ink.frustumCulled = false;
    this.root.add(this.mesh, this.ink);
    this.root.visible = false;
  }

  /** Throw `n` stars out from a point. */
  burst(at: THREE.Vector3, n: number, speed: number): void {
    for (let i = 0; i < n; i++) {
      const f = this.flying[this.next];
      if (!f) return;
      this.next = (this.next + 1) % FLYING;
      const a = ((i + 0.5) / n) * Math.PI * 2;
      f.age = 0;
      // Start around the head, not in a clump on the face.
      f.p.set(at.x + Math.cos(a) * 0.7, at.y + Math.sin(a) * 0.7, at.z - 0.5);
      f.v.set(Math.cos(a) * speed, Math.sin(a) * speed * 0.8 + 2, (i % 3) * 0.6 - 0.4);
      f.spin = 7 + (i % 4) * 2;
    }
  }

  clear(): void {
    for (const f of this.flying) f.age = LIFE;
  }

  /** `head` is the floored rival's head, or null while they are on their feet. */
  update(dt: number, now: number, head: THREE.Object3D | null, calm: boolean): void {
    const { o } = this;
    let n = 0;
    const put = (): void => {
      o.updateMatrix();
      this.mesh.setMatrixAt(n++, o.matrix);
    };
    for (const f of this.flying) {
      if (f.age >= LIFE) continue;
      f.age += dt;
      f.v.y -= 9 * dt;
      f.p.addScaledVector(f.v, dt);
      if (f.p.y < 0.15 && f.v.y < 0) f.v.y *= -0.5;
      o.position.copy(f.p);
      o.rotation.set(f.age * 2, f.age * f.spin, f.age * f.spin * 0.6);
      o.scale.setScalar(Math.max(0.01, 1.1 * Math.min(1, (LIFE - f.age) * 4)));
      put();
    }
    this.dizzy = head ? Math.min(1, this.dizzy + dt * 3) : 0;
    if (head) {
      head.getWorldPosition(this.centre);
      const turn = calm ? 0 : now * 2.4;
      for (let i = 0; i < DIZZY; i++) {
        const a = turn + (i / DIZZY) * Math.PI * 2;
        o.position.set(Math.cos(a) * 0.85, 1.05 + Math.sin(a * 2) * 0.08, Math.sin(a) * 0.7);
        o.position.multiplyScalar(this.dizzy).add(this.centre);
        o.rotation.set(-0.5, calm ? 0 : now * 3 + i, 0);
        o.scale.setScalar(Math.max(0.01, this.dizzy * 1.25));
        put();
      }
    }
    this.root.visible = n > 0;
    this.mesh.count = this.ink.count = n;
    if (n) this.mesh.instanceMatrix.needsUpdate = true;
  }
}
