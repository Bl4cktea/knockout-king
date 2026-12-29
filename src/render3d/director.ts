import * as THREE from 'three';
import { G, O, P } from '../sim/state';
import { clamp } from '../util/math';
import { FightEvents } from './fx-events';
import { Shake } from './fx-shake';
import { COUNTS, FALLS, RETURN, frameShot } from './fx-shots';
import { DODGE, HEAD_Y, YOU_Z } from './layout';

/** `ease`: seconds at the end over which speed climbs back to normal instead of snapping. */
interface Slow {
  time: number;
  rate: number;
  ease: number;
}
const KO_SLOW: Slow = { time: 2, rate: 0.16, ease: 0.9 };
// How long these two last is part of the difficulty: don't change them.
const STAR_SLOW: Slow = { time: 0.35, rate: 0.35, ease: 0 };
const PERFECT_SLOW: Slow = { time: 0.4, rate: 0.35, ease: 0 };
const NORMAL: Slow = { time: 0, rate: 1, ease: 0 };

/** The punch that floors the rival is seen from the fight view for this long before the cut. */
const LAND = 0.14;
/** How long the camera stays on the landing before cutting to the count. */
const LINGER = 0.5;
/** The intro sweep, in seconds of G.introT. The fight starts at 1.8. */
const SWEEP_FROM = 0.55;
export const SWEEP_TO = 1.5;

type View = 'title' | 'intro' | 'fight' | 'fall' | 'count' | 'rise' | 'low' | 'win';

const smooth = (t: number): number => t * t * (3 - 2 * t);

/**
 * Watches the fight for big moments and answers with camera moves and slow motion. It only reads the
 * simulation: slow motion is a rate the main loop applies to real time before stepping.
 */
export class Director {
  /** Real seconds since the current knockdown, or -1. */
  ko = -1;
  /** 0 (calm) .. 1 (roaring): how excited the crowd is. */
  hype = 0;
  private slow = 0;
  private slowKind = NORMAL;
  private prev = { down: false, big: false, counter: 0 };
  private events = new FightEvents();
  private shake = new Shake();
  private view: View | '' = '';
  /** Real seconds in the current view. */
  private t = 0;
  private thud = -1;
  /** Counts knockdowns, so each one is filmed differently. */
  private take = -1;
  private side = 1;
  private pos = new THREE.Vector3();
  private look = new THREE.Vector3();
  private wantPos = new THREE.Vector3();
  private wantLook = new THREE.Vector3();

  private slowDown(s: Slow): void {
    this.slow = s.time;
    this.slowKind = s;
  }

  /** Call after every simulation step, so no event is missed between frames. */
  afterStep(): void {
    const down = O.st === 'down';
    const big = !!P.punch?.big;
    if (G.scene === 'intro') {
      this.slow = 0;
      this.shake.stop();
    } else if (down && !this.prev.down) {
      this.slowDown(KO_SLOW);
      this.ko = 0;
      this.thud = -1;
      this.take++;
      // Film from the side you did not lean to or punch from, so you never block the view.
      this.side = -Math.sign(Math.abs(P.x) > 15 ? P.x : (P.punch?.hand ?? 1));
    } else if (!down && big && !this.prev.big) this.slowDown(STAR_SLOW);
    else if (P.counterWin > this.prev.counter + 0.5) this.slowDown(PERFECT_SLOW);
    if (!down && G.scene !== 'win') this.ko = -1;
    this.prev.down = down;
    this.prev.big = big;
    this.prev.counter = P.counterWin;
    for (const m of this.events.read()) {
      this.shake.hit(m);
      if (m === 'thud') this.thud = this.ko;
    }
  }

  /** Speed of the simulation for the next `dt` real seconds. */
  rate(dt: number): number {
    if (this.slow <= 0) return 1;
    this.slow = Math.max(0, this.slow - dt);
    const { rate, ease } = this.slowKind;
    return this.slow < ease ? 1 - (1 - rate) * smooth(this.slow / ease) : rate;
  }

  private choose(): View {
    if (G.scene !== 'fight') return G.scene === 'lose' ? 'low' : G.scene;
    if (G.playerDown) return 'low';
    if (this.ko >= 0) {
      if (this.thud >= 0 && this.ko > this.thud + LINGER) return 'count';
      return this.ko < LAND ? 'fight' : 'fall';
    }
    return O.st === 'getup' ? 'rise' : 'fight';
  }

  /** Aim `wantPos` and `wantLook`, and return how quickly the camera moves there. */
  private frame(aspect: number, now: number, calm: boolean): number {
    const p = this.wantPos;
    const l = this.wantLook;
    const t = calm ? 0 : this.t;
    // Leaning and swaying with the player is left out when motion is reduced.
    const x = calm ? 0 : P.x * DODGE;
    switch (this.view) {
      case 'title': {
        const a = 0.45 + (calm ? 0 : Math.sin(now * 0.3) * 0.36);
        p.set(Math.sin(a) * 7, 3.2, 1.4 + Math.cos(a) * 7);
        l.set(0, 3, 1.3); // keeps heads clear of the title text
        return 3;
      }
      case 'intro': {
        // The face fills the middle third of the height, or as much of a narrow screen's width.
        const d = clamp(3.6 * aspect, 3, 4.8);
        const drift = calm ? 0 : Math.min(G.introT, SWEEP_FROM) * 0.2;
        p.set(Math.sin(0.5 - drift) * d, HEAD_Y + 0.15, 0.1 + Math.cos(0.5 - drift) * d);
        l.set(0, HEAD_Y, 0.1);
        const k = clamp((G.introT - SWEEP_FROM) / (SWEEP_TO - SWEEP_FROM), 0, 1);
        this.sweep(calm ? Math.round(k) : smooth(k));
        return Infinity;
      }
      case 'fall':
      case 'count': {
        const shots = this.view === 'fall' ? FALLS : COUNTS;
        const shot = shots[this.take % shots.length];
        if (shot) frameShot(shot, t, this.side, p, l);
        return Infinity;
      }
      case 'low':
        // Down by your corner, looking up at the rival gloating over you.
        p.set(-1.9 - Math.min(t, 12) * 0.05, 1.25, 6.2);
        l.set(0.1, 2.5, 0);
        return 2.8;
      case 'win': {
        // Swing around your front; a full circle would go through the ropes behind you.
        const a = 0.35 + Math.sin(t * 0.35) * 0.75;
        const d = 3.9 + 1.2 * Math.exp(-1.6 * t);
        p.set(Math.sin(a) * d, 2.45, YOU_Z - Math.cos(a) * d);
        l.set(0, 1.65, YOU_Z);
        // Sideways phones show the result card on the right, so stand to the left of it.
        const aside = clamp((aspect - 1.5) * 1.6, 0, 1.1);
        p.x -= Math.cos(a) * aside;
        p.z -= Math.sin(a) * aside;
        l.x -= Math.cos(a) * aside;
        l.z -= Math.sin(a) * aside;
        return Infinity;
      }
      default:
        this.fightView(p, l, x);
        if (!calm && P.punch?.big) p.lerp(l, 0.24);
        else if (!calm && this.ko >= 0) p.lerp(l, 0.14);
        else if (!calm && P.counterWin > 0) p.lerp(l, 0.06);
        return this.view === 'rise' ? 3.2 : 9;
    }
  }

  private fightView(p: THREE.Vector3, l: THREE.Vector3, x: number): void {
    p.set(x * 0.35, 4.55, 7.7);
    l.set(x * 0.12, 2.35, 0);
  }

  /** Blend the framing of the rival's face into the fight view: 0 is the face, 1 the fight. */
  private sweep(k: number): void {
    const p = this.wantPos;
    const l = this.wantLook;
    const [px, py, pz] = [p.x, p.y, p.z];
    const [lx, ly, lz] = [l.x, l.y, l.z];
    this.fightView(p, l, 0);
    p.set(px + (p.x - px) * k, py + (p.y - py) * k, pz + (p.z - pz) * k);
    l.set(lx + (l.x - lx) * k, ly + (l.y - ly) * k, lz + (l.z - lz) * k);
  }

  update(cam: THREE.PerspectiveCamera, dt: number, now: number, calm: boolean): void {
    if (this.ko >= 0) this.ko += dt;
    const excited = this.ko >= 0 || G.scene === 'win' ? 1 : P.counterWin > 0 ? 0.4 : 0;
    this.hype += (excited - this.hype) * Math.min(1, dt * 4);

    const view = this.choose();
    const from = this.view;
    this.t += dt;
    if (view !== from) {
      this.view = view;
      this.t = 0;
    }
    const speed = this.frame(cam.aspect, now, calm);
    // Hard cuts between scenes; glides only where the straight way there is clear.
    const glide = view === from || view === 'fight' || (view === 'low' && from === 'fight');
    if (view === 'rise' && view !== from && !calm) {
      this.pos.set(RETURN[0] * this.side, RETURN[1], RETURN[2]);
      this.look.set(0, 1.4, -0.4);
    } else {
      // Reduced motion: always cut to the new view instead of swooping there.
      const f = calm || !glide || speed === Infinity ? 1 : 1 - Math.exp(-speed * dt);
      this.pos.lerp(this.wantPos, f);
      this.look.lerp(this.wantLook, f);
    }
    cam.position.copy(this.pos);
    cam.lookAt(this.look);
    if (calm) this.shake.stop();
    else this.shake.apply(cam, dt, now);
  }
}
