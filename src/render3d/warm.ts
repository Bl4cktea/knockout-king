import * as THREE from 'three';

/**
 * Draw everything in a scene once, hidden things included, into a corner a few pixels wide. The
 * first real use of a shader or picture otherwise stalls a phone mid-punch. The caller draws the
 * proper frame straight afterwards, so none of this is ever seen.
 */
export function warmUp(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  cam: THREE.Camera,
  size: { w: number; h: number },
): void {
  const undo: (() => void)[] = [];
  scene.traverse((o) => {
    const { visible, frustumCulled } = o;
    // Venue lights are all on already, and switching one on would mean different shaders.
    if (o instanceof THREE.Light) return;
    o.visible = true;
    o.frustumCulled = false;
    undo.push(() => {
      o.visible = visible;
      o.frustumCulled = frustumCulled;
    });
    if (o instanceof THREE.InstancedMesh) {
      const { count } = o;
      // Drawing works out and keeps the bounds. Do it now, while everyone is still counted, or the
      // rest would later be skipped as out of view.
      if (!o.boundingSphere) o.computeBoundingSphere();
      o.count = Math.min(1, o.instanceMatrix.count);
      undo.push(() => (o.count = count));
    } else if (o instanceof THREE.Mesh && o.geometry instanceof THREE.InstancedBufferGeometry) {
      const geo = o.geometry;
      const { instanceCount } = geo;
      geo.instanceCount = 1;
      undo.push(() => (geo.instanceCount = instanceCount));
    }
  });
  try {
    renderer.setViewport(0, 0, 4, 4);
    renderer.render(scene, cam);
  } finally {
    renderer.setViewport(0, 0, size.w, size.h);
    for (const f of undo) f();
  }
}

/** Every picture used in a scene, once each. */
export function texturesIn(root: THREE.Object3D): THREE.Texture[] {
  const out = new Set<THREE.Texture>();
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const mats = o.material as THREE.Material | THREE.Material[];
    for (const m of Array.isArray(mats) ? mats : [mats]) {
      const { map } = m as THREE.MeshBasicMaterial;
      if (map) out.add(map);
    }
  });
  return [...out];
}
