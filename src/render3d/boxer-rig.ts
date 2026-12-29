import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { fuse } from './boxer-mesh';

/** Most moving pieces one boxer can have. Kept small: every one costs four shader constants. */
export const MAX_BONES = 18;

const HEAD = `attribute float bone;\nuniform mat4 uBones[${MAX_BONES}];\n`;
// Limbs are stretched to length, so normals are divided by the stretch to keep the shading right.
const NORMAL = `mat3 rig = mat3(uBones[int(bone)]);
  vec3 objectNormal = rig * (normal / vec3(dot(rig[0], rig[0]), dot(rig[1], rig[1]), dot(rig[2], rig[2])));`;
const place = (fat: string): string =>
  `vec3 transformed = (uBones[int(bone)] * vec4(position + normal * ${fat}, 1.)).xyz;`;

const mark = (g: THREE.BufferGeometry, bone: number): THREE.BufferGeometry => {
  const n = g.getAttribute('position').count;
  return g.setAttribute('bone', new THREE.BufferAttribute(new Float32Array(n).fill(bone), 1));
};

/** Refreshed as part of the scene's own matrix update, after everything it follows. */
class RigMesh extends THREE.Mesh {
  constructor(
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    private follow?: () => void,
  ) {
    super(geo, mat);
    // The bones already hold world positions, so the mesh itself stays at the origin.
    this.matrixAutoUpdate = this.matrixWorldAutoUpdate = false;
    // Its corners are placed on the graphics card, so its real bounds are unknown here.
    this.frustumCulled = false;
  }
  override updateMatrixWorld(): void {
    this.follow?.();
  }
}

/**
 * Draws all of a boxer's separately moving pieces together: one mesh per material, plus one for
 * every outline, which also throws the shadow. Without it a boxer costs some fifty draw calls.
 */
export class Rig {
  private bones: THREE.Object3D[] = [];
  private pieces = new Map<THREE.Material, THREE.BufferGeometry[]>();
  private hulls: THREE.BufferGeometry[] = [];
  private uni = { uBones: { value: new Float32Array(MAX_BONES * 16) } };

  /** A pivot whose pieces are drawn by this rig. */
  bone(parent: THREE.Object3D): THREE.Object3D {
    const b = new THREE.Object3D();
    parent.add(b);
    this.follow(b);
    return b;
  }

  /** Let the rig follow an object it did not make. */
  private follow(o: THREE.Object3D): number {
    let i = this.bones.indexOf(o);
    if (i < 0) i = this.bones.push(o) - 1;
    if (i >= MAX_BONES) throw new Error('Too many moving pieces');
    return i;
  }

  /** Paint a tree of parts onto a pivot. */
  add(tree: THREE.Object3D, mat: THREE.Material, bone: THREE.Object3D): void {
    const i = this.follow(bone);
    const { solid, hull } = fuse(tree);
    let list = this.pieces.get(mat);
    if (!list) this.pieces.set(mat, (list = []));
    list.push(mark(solid, i));
    if (hull) this.hulls.push(mark(hull, i));
  }

  /** An outline for something drawn elsewhere. */
  outline(geo: THREE.BufferGeometry, bone: THREE.Object3D): void {
    this.hulls.push(mark(geo, this.follow(bone)));
  }

  private patch<M extends THREE.Material>(mat: M, fat: string): M {
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.uni);
      s.vertexShader =
        HEAD +
        s.vertexShader
          .replace('#include <beginnormal_vertex>', NORMAL)
          .replace('#include <begin_vertex>', place(fat));
    };
    mat.customProgramCacheKey = () => 'rig' + fat;
    return mat;
  }

  /** Call once everything has been added. */
  build(root: THREE.Object3D): void {
    for (const [mat, list] of this.pieces)
      root.add(new RigMesh(mergeGeometries(list), this.patch(mat, '0.')));
    const ink = new THREE.MeshBasicMaterial({ color: '#1a0a0a', side: THREE.BackSide });
    const hull = new RigMesh(mergeGeometries(this.hulls), this.patch(ink, '.028'), () => {
      const { value } = this.uni.uBones;
      this.bones.forEach((b, i) => b.matrixWorld.toArray(value, i * 16));
    });
    hull.castShadow = true;
    hull.renderOrder = 1; // after what it outlines, which hides most of it
    hull.customDepthMaterial = this.patch(new THREE.MeshDepthMaterial(), '0.');
    root.add(hull); // last, so every bone has moved before it looks
    this.pieces.clear();
    this.hulls = [];
  }
}
