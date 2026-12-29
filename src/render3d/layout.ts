import type * as THREE from 'three';

/**
 * Where things stand, in world units. 100 px of the original 2D game is 1 unit, the rival stands at
 * the origin facing +z, and you stand in front of them facing away from the camera.
 */
export const HEAD_Y = 3.4;
export const YOU_Z = 3;
/** World units per logical px of the player's dodge. */
export const DODGE = 0.0165;
export const RING_HALF = 5.6;
export const RING_Z = 1;

/** Logical 2D position (640x480, as used by the simulation's effects) to world, at glove depth. */
export function logicalToWorld(out: THREE.Vector3, x: number, y: number): THREE.Vector3 {
  return out.set((x - 320) * 0.01, HEAD_Y - (y - 172) * 0.01, 0.9);
}
