import * as THREE from 'three';
import { O, P } from '../sim/state';
import type { Boxer } from './boxer';
import { glowSprite, part, toon } from './toon';

/** Punch impacts: a soft flash, an expanding ring, and the mouthguard a knockdown sends flying. */
export class Impact {
  readonly root = new THREE.Group();
  private flash = glowSprite('#fff3c0');
  private ring = new THREE.Mesh(
    new THREE.RingGeometry(0.8, 1, 40),
    new THREE.MeshBasicMaterial({ color: '#ffd23f', transparent: true, depthWrite: false }),
  );
  private guard: THREE.Mesh;
  private guardV = new THREE.Vector3();
  private power = 0;
  private big = false;
  private prev = { flash: 0, down: false };

  constructor() {
    this.guard = part(
      new THREE.TorusGeometry(0.14, 0.06, 10, 16, Math.PI),
      toon('#7dff9b'),
      this.root,
    );
    this.guard.visible = false;
    this.root.add(this.flash, this.ring);
  }

  /** Call after every simulation step. */
  afterStep(foe: Boxer): void {
    const down = O.st === 'down';
    if (O.flash > this.prev.flash) {
      this.power = 1;
      this.big = !!P.punch?.big;
      foe.head.getWorldPosition(this.flash.position);
      this.flash.position.z += 0.85;
      this.ring.position.copy(this.flash.position);
    }
    if (down && !this.prev.down) {
      foe.head.getWorldPosition(this.guard.position);
      this.guard.position.z += 0.7;
      this.guardV.set(2.2, 4.2, 0.6);
    }
    this.guard.visible = down;
    this.prev.flash = O.flash;
    this.prev.down = down;
  }

  /** `dt` is real seconds and `rate` the current slow-motion speed. */
  update(dt: number, rate: number, cam: THREE.Camera, calm: boolean): void {
    this.power = Math.max(0, this.power - dt * (this.big ? 2.2 : 5));
    this.flash.visible = this.ring.visible = this.power > 0;
    this.flash.scale.setScalar((this.big ? 5 : 2) * this.power);
    this.flash.material.opacity = this.power * (calm ? 0.3 : 0.9);
    this.ring.scale.setScalar(Math.max(0.01, 1 - this.power) * (this.big ? 3.4 : 1.2));
    this.ring.material.opacity = this.power;
    this.ring.quaternion.copy(cam.quaternion);
    if (!this.guard.visible) return;
    // Never quite as slow as the fight, so it still arcs across the view.
    const d = dt * Math.max(rate, 0.35);
    this.guardV.y -= 7 * d;
    this.guard.position.addScaledVector(this.guardV, d);
    this.guard.rotation.x += this.guardV.length() * d * 1.6;
    if (this.guard.position.y < 0.1) {
      this.guard.position.y = 0.1;
      this.guardV.multiplyScalar(0.4);
      this.guardV.y = Math.abs(this.guardV.y);
    }
  }
}
