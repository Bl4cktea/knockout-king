import * as THREE from 'three';

const bands = new THREE.DataTexture(new Uint8Array([95, 165, 225, 255]), 4, 1, THREE.RedFormat);
bands.needsUpdate = true;

/** Cartoon material: light falls in flat bands. */
export const toon = (
  color: THREE.ColorRepresentation,
  extra: THREE.MeshToonMaterialParameters = {},
): THREE.MeshToonMaterial => new THREE.MeshToonMaterial({ color, gradientMap: bands, ...extra });

const ink = new THREE.MeshBasicMaterial({ color: '#1a0a0a', side: THREE.BackSide });
ink.onBeforeCompile = (s) => {
  s.vertexShader = s.vertexShader.replace(
    '#include <begin_vertex>',
    'vec3 transformed = position + normal * 0.028;',
  );
};

/** Add a mesh with a comic outline (an inside-out, slightly fatter copy of itself). */
export function part(
  geo: THREE.BufferGeometry,
  mat: THREE.Material | THREE.Material[],
  parent: THREE.Object3D,
  x = 0,
  y = 0,
  z = 0,
  outline = true,
): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  if (outline) m.add(new THREE.Mesh(geo, ink));
  parent.add(m);
  return m;
}

/** Take every shared outline off a tree. */
export function dropOutlines(root: THREE.Object3D): void {
  const all: THREE.Object3D[] = [];
  root.traverse((o) => {
    if (o instanceof THREE.Mesh && o.material === ink) all.push(o);
  });
  for (const o of all) o.removeFromParent();
}

export function canvasTexture(
  w: number,
  h: number,
  draw?: (c: CanvasRenderingContext2D) => void,
): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const c = cv.getContext('2d');
  if (c && draw) draw(c);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

let glowTex: THREE.CanvasTexture | null = null;
/** Soft round light. The texture is shared, so it must survive disposeTree. */
export function glowSprite(color: string): THREE.Sprite {
  glowTex ??= canvasTexture(128, 128, (c) => {
    const g = c.createRadialGradient(64, 64, 4, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.4, 'rgba(255,255,255,.4)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, 128, 128);
  });
  return new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: glowTex,
      color,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
}

/** Remove an object and free its GPU memory, leaving shared textures and the outline alone. */
export function disposeTree(root: THREE.Object3D): void {
  root.removeFromParent();
  root.traverse((o) => {
    if (o instanceof THREE.InstancedMesh) o.dispose();
    if (o instanceof THREE.Mesh) (o.geometry as THREE.BufferGeometry).dispose();
    if (!(o instanceof THREE.Mesh || o instanceof THREE.Sprite)) return;
    if (o instanceof THREE.Mesh) o.customDepthMaterial?.dispose();
    const mats = o.material as THREE.Material | THREE.Material[];
    for (const m of Array.isArray(mats) ? mats : [mats]) {
      if (m === ink) continue;
      const map = (m as THREE.MeshToonMaterial).map;
      if (map && map !== glowTex) map.dispose();
      m.dispose();
    }
  });
}
