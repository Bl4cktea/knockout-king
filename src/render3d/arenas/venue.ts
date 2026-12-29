import * as THREE from 'three';
import { isReducedMotion } from '../../settings';
import type { Quality } from '../quality';
import { disposeTree, dropOutlines } from '../toon';
import { buildCrowd } from './crowd';
import type { CrowdStyle, Seat } from './crowd';
import { buildBeams, buildFlashes, buildSpray } from './effects';
import type { Beam, Spray } from './effects';
import type { Arena } from './index';
import { buildLights } from './kit';
import type { Lights } from './kit';
import { buildRing } from './ring';
import type { RingStyle } from './ring';

/** What each frame looks like to a venue's own set pieces. `move` is 1, or 0 when motion is reduced. */
export type SetPiece = (t: number, hype: number, move: number) => void;

export interface VenueStyle {
  lights: Lights;
  ring: RingStyle;
  seats: Seat[];
  crowd: CrowdStyle;
  beams: Beam[];
  /** Always in the air. `moving` ones are left out when motion is reduced. */
  sprays?: (Spray & { moving?: boolean })[];
  /** Fired when the crowd goes wild. */
  confetti?: Spray;
  /** Walls and furniture; returns whatever has to move. */
  build: (root: THREE.Group) => SetPiece[];
}

/** Seconds between confetti bursts while the crowd keeps roaring. */
const RELOAD = 6;

/** Decides when the confetti goes off: once when the roar starts, then every few seconds. */
export class Cannon {
  /** Clock time of the last burst, or far in the past. */
  fired = -1e6;
  private armed = true;
  update(t: number, hype: number): number {
    if (hype < 0.4) this.armed = true;
    else if (hype > 0.75 && (this.armed || t - this.fired > RELOAD)) {
      this.fired = t;
      this.armed = false;
    }
    return this.fired;
  }
}

/** Put a venue together: the shared ring, crowd, lights and beams plus its own set pieces. */
export function buildVenue(q: Quality, s: VenueStyle): Arena {
  const root = new THREE.Group();
  buildLights(root, s.lights, q.shadow);
  const moving = s.build(root);
  if (!q.outlines) dropOutlines(root);
  const ring = buildRing(root, s.ring);
  const crowd = buildCrowd(root, s.seats, s.crowd, q.fineCrowd);
  const beams = buildBeams(root, s.beams);
  const sprays = (s.sprays ?? []).map((x) => ({ ...buildSpray(root, x), moving: x.moving }));
  const flashes = buildFlashes(root, s.seats);
  const confetti = s.confetti && buildSpray(root, s.confetti);
  const cannon = new Cannon();

  return {
    root,
    frontRopes: ring.front,
    update(t, hype, shake) {
      const calm = isReducedMotion();
      const move = calm ? 0 : 1;
      ring.update(t, shake);
      crowd.update(t, hype, calm ? 0.2 : 1);
      beams(t, hype, move);
      for (const m of moving) m(t, hype, move);
      for (const x of sprays) {
        x.uni.uT.value = t;
        x.pts.visible = !(calm && x.moving);
      }
      flashes.uni.uT.value = t;
      flashes.pts.visible = hype > 0.3;
      if (confetti) {
        const at = cannon.update(t, hype);
        confetti.uni.uT.value = t;
        confetti.uni.uB.value = Math.max(0, at);
        confetti.pts.visible = !calm && t - at < RELOAD;
      }
    },
    lighten: (share) => crowd.keep(share),
    dispose() {
      for (const x of [flashes, confetti, ...sprays]) x?.dispose();
      root.traverse((o) => {
        if (o instanceof THREE.Light) (o as THREE.Light).dispose(); // frees the shadow map
      });
      disposeTree(root);
    },
  };
}
