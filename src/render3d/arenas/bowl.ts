import * as THREE from 'three';
import { RING_Z as CZ } from '../layout';
import { mulberry32 } from '../../util/math';
import { canvasTexture, toon } from '../toon';
import type { Beam } from './effects';
import { BEHIND, FLOOR, Kit, picture } from './kit';

export interface BowlStyle {
  rows: number;
  r: number;
  gap: number;
  rise: number;
  step: string;
  /** Colours of the far stands: seats in the dark, people, and the light strip round the balcony. */
  dark: string;
  people: readonly string[];
  strip: string;
  roof: string;
}

/**
 * A big round hall: real steps for the seats, then a painted upper deck and roof, so the stands seem
 * to go on for ever at the cost of three draw calls.
 */
export function buildBowl(root: THREE.Object3D, o: BowlStyle): void {
  const at = (mesh: THREE.Mesh, y = FLOOR): THREE.Mesh => {
    mesh.position.set(0, y, CZ);
    mesh.renderOrder = BEHIND;
    root.add(mesh);
    return mesh;
  };
  const steps = [new THREE.Vector2(0.01, 0), new THREE.Vector2(o.r - 0.7, 0)];
  for (let i = 1; i < o.rows; i++) {
    const x = o.r + i * o.gap - 0.7;
    steps.push(new THREE.Vector2(x, (i - 1) * o.rise), new THREE.Vector2(x + 0.01, i * o.rise));
  }
  const edge = o.r + o.rows * o.gap - 0.4;
  const top = (o.rows - 1) * o.rise;
  steps.push(new THREE.Vector2(edge, top));
  at(new THREE.Mesh(new THREE.LatheGeometry(steps, 48), toon(o.step, { side: 2, fog: false })));

  const rnd = mulberry32(5);
  const tex = canvasTexture(1024, 512, (c) => {
    c.fillStyle = o.dark;
    c.fillRect(0, 0, 1024, 512);
    // rows of tiny spectators, fading into the dark towards the roof
    for (let y = 70; y < 500; y += 27) {
      if (y > 225 && y < 285) continue;
      const near = y / 512;
      for (let x = 0; x < 1024; x += 24) {
        if (rnd() < 0.12) continue;
        const px = Math.min(1010, Math.max(14, x + rnd() * 10));
        c.globalAlpha = near * near * 0.75;
        c.fillStyle = o.people[Math.floor(rnd() * o.people.length)] as string;
        c.fillRect(px - 9, y + 6, 18, 18);
        c.beginPath();
        c.arc(px, y, 7, 0, 7);
        c.fill();
      }
    }
    c.globalAlpha = 1;
    c.fillStyle = o.step;
    c.fillRect(0, 232, 1024, 46);
    c.fillStyle = o.strip;
    c.fillRect(0, 238, 1024, 7);
    for (let x = 0; x < 1024; x += 64) c.fillRect(x + 8, 254, 48, 10);
    const g = c.createLinearGradient(0, 0, 0, 120);
    g.addColorStop(0, o.roof);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, 1024, 120);
  });
  tex.wrapS = THREE.RepeatWrapping;
  tex.repeat.x = 6;
  const height = 13;
  const wall = new THREE.CylinderGeometry(edge + 5, edge, height, 48, 1, true);
  at(new THREE.Mesh(wall, picture(tex, THREE.BackSide)), FLOOR + top + height / 2);
  const roof = new THREE.CircleGeometry(edge + 5.1, 48);
  const lid = new THREE.MeshBasicMaterial({ color: o.roof, fog: false });
  at(new THREE.Mesh(roof, lid), FLOOR + top + height).rotation.x = Math.PI / 2;
}

const RIG_Y = 9.4;
const RIG_Z = -3;
const lampX = (i: number): number => (i - 2.5) * 3;

/** The lighting truss over the ring, with a lamp above each beam. */
export function buildRig(root: THREE.Object3D, metal: string, bulb: string): void {
  const kit = new Kit();
  const glow = new Kit();
  for (const dz of [-0.4, 0.4]) {
    kit.bar(metal, 0.09, [-9, RIG_Y + 1.3, RIG_Z + dz], [9, RIG_Y + 1.3, RIG_Z + dz]);
    kit.bar(metal, 0.09, [-9, RIG_Y + 0.6, RIG_Z + dz], [9, RIG_Y + 0.6, RIG_Z + dz]);
  }
  for (let x = -9; x < 9; x += 1.5)
    kit.bar(metal, 0.06, [x, RIG_Y + 0.6, RIG_Z + 0.4], [x + 1.5, RIG_Y + 1.3, RIG_Z + 0.4]);
  for (const x of [-8, 8]) kit.bar(metal, 0.04, [x, RIG_Y + 1.3, RIG_Z], [x, RIG_Y + 9, RIG_Z]);
  for (let i = 0; i < 6; i++) {
    kit.can(metal, 0.28, 0.45, 0.7, [lampX(i), RIG_Y + 0.3, RIG_Z]);
    glow.can(bulb, 0.36, 0.36, 0.05, [lampX(i), RIG_Y - 0.06, RIG_Z]);
  }
  kit.build(root);
  glow.build(root, { glow: true });
}

/** Beams from every lamp on the rig, leaning away from the middle so the rival stays clear. */
export const bowlBeams = (a: string, b: string, power: number): Beam[] =>
  Array.from({ length: 6 }, (_, i) => ({
    at: [lampX(i), RIG_Y, RIG_Z] as const,
    color: i % 2 ? b : a,
    tilt: [(i - 2.5) * 0.09, -0.12] as const,
    swing: 0.16,
    length: 11,
    width: 2,
    power: power * (i === 2 || i === 3 ? 0.55 : 1),
  }));
