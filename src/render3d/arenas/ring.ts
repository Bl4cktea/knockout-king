import * as THREE from 'three';
import { RING_HALF as R, RING_Z as CZ } from '../layout';
import { canvasTexture, toon } from '../toon';
import { FLOOR, Kit } from './kit';

export interface RingStyle {
  /** Paint the mat on a square canvas `s` pixels wide; the bottom edge is nearest the camera. */
  mat: (c: CanvasRenderingContext2D, s: number) => void;
  apron: string;
  trim: string;
  post: string;
  knob: string;
  /** Bottom to top. */
  ropes: readonly [string, string, string];
}

const ROPE_Y = [1.05, 1.8, 2.55] as const;
const SIZE = R * 2 + 1.2;

const ink = (): THREE.MeshBasicMaterial =>
  new THREE.MeshBasicMaterial({ color: '#1a0a0a', side: THREE.BackSide });

/** The ring: mat, apron, posts and ropes that shiver when a punch shakes the place. */
export function buildRing(root: THREE.Object3D, style: RingStyle) {
  const mat = new THREE.Mesh(
    new THREE.PlaneGeometry(SIZE, SIZE),
    toon('#ffffff', { map: canvasTexture(1024, 1024, (c) => style.mat(c, 1024)) }),
  );
  mat.rotation.x = -Math.PI / 2;
  mat.position.z = CZ;
  mat.receiveShadow = true;
  mat.renderOrder = -1; // before the box it lies on
  root.add(mat);

  const front = new THREE.Group();
  root.add(front);
  const base = new Kit()
    .box(style.apron, [SIZE, 1.5, SIZE], [0, -0.76, CZ])
    .box(style.trim, [SIZE + 0.1, 0.18, SIZE + 0.1], [0, -0.12, CZ]);
  // steps up to the ring, a stool and a bucket: somebody works here
  for (let i = 0; i < 3; i++)
    base.box(style.post, [1.5, 0.12, 0.42], [-4.4, -1.15 + i * 0.4, -5.3 - (2 - i) * 0.42 - 0.3]);
  base
    .can(style.knob, 0.34, 0.34, 0.12, [6.7, -0.5, -3.6])
    .can(style.post, 0.08, 0.2, 1, [6.7, -1, -3.6])
    .can(style.trim, 0.3, 0.22, 0.5, [6.8, FLOOR + 0.25, -2.6]);
  const near = new Kit();
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      const [x, z] = [sx * R, CZ + sz * R];
      const kit = sz > 0 ? near : base;
      kit.can(style.post, 0.17, 0.17, 3.3, [x, 1.6, z]).ball(style.knob, 0.24, [x, 3.3, z]);
      style.ropes.forEach((c, i) =>
        kit.add(new THREE.CapsuleGeometry(0.22, 0.2, 3, 9), c, [
          x - sx * 0.2,
          ROPE_Y[i] as number,
          z - sz * 0.2,
        ]),
      );
    }
  base.build(root, { shadow: true });
  near.build(front, { shadow: true });

  // Ropes bend most in the middle and not at all at the posts. The outline has to bend with them.
  const uni = { uT: { value: 0 }, uS: { value: 0 } };
  const bend = <M extends THREE.Material>(m: M, fat: string): M => {
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, uni);
      s.vertexShader =
        'uniform float uT;uniform float uS;\n' +
        s.vertexShader.replace(
          '#include <begin_vertex>',
          `vec3 transformed = position + normal * ${fat};
           vec2 q = vec2(position.x, position.z - ${CZ.toFixed(1)}) / ${R.toFixed(1)};
           float mid = 1. - min(1., min(q.x * q.x, q.y * q.y));
           transformed.y += sin(uT * 45. + position.y * 7.) * uS * mid;`,
        );
    };
    m.customProgramCacheKey = () => 'rope' + fat;
    return m;
  };
  const ropes = (kit: Kit, parent: THREE.Object3D): void => {
    const m = kit.build(parent, { outline: false, shadow: true });
    bend(m.material as THREE.Material, '0.');
    parent.add(new THREE.Mesh(m.geometry, bend(ink(), '.028')));
  };
  const far = new Kit();
  const close = new Kit();
  const turn = Math.PI / 2;
  style.ropes.forEach((c, i) => {
    const y = ROPE_Y[i] as number;
    // several segments along the length, so there is something to bend
    const rope = (): THREE.BufferGeometry =>
      new THREE.CylinderGeometry(0.075, 0.075, R * 2, 6, 8, true);
    far.add(rope(), c, [0, y, CZ - R], [0, 0, turn]);
    for (const s of [-1, 1]) far.add(rope(), c, [s * R, y, CZ], [turn, 0, 0]);
    close.add(rope(), c, [0, y, CZ + R], [0, 0, turn]);
  });
  ropes(far, root);
  ropes(close, front);

  return {
    front,
    update(t: number, shake: number): void {
      uni.uT.value = t;
      uni.uS.value = shake * 0.006;
    },
  };
}

/** Shared mat finish: base colour, border line and a round badge behind the emblem. */
export function matBase(
  c: CanvasRenderingContext2D,
  s: number,
  o: { mat: string; line: string; badge: string; radius?: number },
): void {
  c.fillStyle = o.mat;
  c.fillRect(0, 0, s, s);
  c.strokeStyle = o.line;
  c.lineWidth = 16;
  c.strokeRect(50, 50, s - 100, s - 100);
  c.beginPath();
  c.arc(s / 2, s / 2, o.radius ?? 250, 0, 7);
  c.fillStyle = o.badge;
  c.fill();
  c.stroke();
}
