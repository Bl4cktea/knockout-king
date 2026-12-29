import { SFX } from './audio-kit';
import type { SfxId, SfxSpec } from './audio-kit';
import { Crowd } from './audio-crowd';
import { Music } from './audio-music';
import type { AudioScene } from './audio-scene';
import { SoundStore } from './audio-store';
import { Bank, Glide, Voices } from './audio-voices';

/** Pitch and level of one play, inside the limits the sound allows. */
export function vary(spec: SfxSpec, rnd: () => number): { rate: number; gain: number } {
  const swing = (range: number): number => (rnd() * 2 - 1) * range;
  return {
    rate: 2 ** (swing(spec.semis) / 12),
    gain: spec.gain * 10 ** (swing(spec.db) / 20),
  };
}

/** Straight up to 0.7, then bends so that no input can ever reach full scale. */
export function clipCurve(n = 1025): Float32Array<ArrayBuffer> {
  const c = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    const a = Math.abs(x);
    c[i] = Math.sign(x) * (a < 0.7 ? a : 0.7 + 0.25 * Math.tanh((a - 0.7) / 0.25));
  }
  return c;
}

/** The body lands this long after the last punch, in fight time (which crawls in slow motion). */
const LANDING = 0.24;

/**
 * The whole sound of the game on one audio context:
 *
 *   music -> crowd+music dip -.
 *   crowd ->                   >- master -> limiter -> soft clip -> mute -> speakers
 *   effects -> effects dip ---'
 *   attack warnings ---------'   (nothing ever ducks these)
 */
export class Engine {
  readonly music: Music;
  readonly crowd: Crowd;
  readonly voices: Voices;
  readonly buses: Record<'music' | 'crowd' | 'effects' | 'cue', GainNode>;
  /** Last node before the speakers. */
  readonly out: GainNode;
  private bank: Bank;
  private bedDip: GainNode;
  private fxDip: GainNode;
  private gate: Glide;
  private muted = false;
  private lastTake: Partial<Record<SfxId, number>> = {};
  private lastPlay: Partial<Record<SfxId, number>> = {};
  private prev = { down: false, player: false, scene: 'title' };
  private falling = -1;
  private beat = 0;

  constructor(
    private ctx: BaseAudioContext,
    store = new SoundStore(),
    private rnd: () => number = Math.random,
  ) {
    const bus = (gain: number, to: AudioNode): GainNode => {
      const g = ctx.createGain();
      g.gain.value = gain;
      g.connect(to);
      return g;
    };
    this.out = ctx.createGain();
    this.out.connect(ctx.destination);
    this.gate = new Glide(ctx, this.out.gain, 1);
    const clip = ctx.createWaveShaper();
    clip.curve = clipCurve();
    clip.connect(this.out);
    // The limiter adds a little gain of its own; the trim takes it back.
    const trim = bus(0.84, clip);
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -5;
    limiter.knee.value = 3;
    limiter.ratio.value = 20;
    limiter.attack.value = 0.002;
    limiter.release.value = 0.12;
    limiter.connect(trim);
    const master = bus(0.72, limiter);
    this.bedDip = bus(1, master);
    this.fxDip = bus(1, master);
    this.buses = {
      music: bus(0.21, this.bedDip),
      crowd: bus(0.85, this.bedDip),
      effects: bus(1, this.fxDip),
      cue: bus(1, master),
    };
    this.bank = new Bank(ctx, store);
    this.voices = new Voices(ctx, 20);
    this.music = new Music(ctx, this.bank, this.buses.music);
    this.crowd = new Crowd(ctx, this.bank, rnd, this.buses.crowd);
  }

  /** Closes the last gate, so sounds already playing go quiet too. */
  setMuted(m: boolean): void {
    this.gate.to(m ? 0 : 1, 0.008);
    if (m && !this.muted) this.music.stop();
    this.muted = m;
  }

  private dip(node: GainNode, to: number, hold: number, back: number): void {
    const t = this.ctx.currentTime;
    node.gain.cancelScheduledValues(t);
    node.gain.setTargetAtTime(to, t, 0.006);
    node.gain.setTargetAtTime(1, t + hold, back);
  }

  play(id: SfxId, loud = 1): void {
    if (this.muted) return;
    const now = this.ctx.currentTime;
    // The same sound twice in one step would only be twice as loud.
    if (now - (this.lastPlay[id] ?? -1) < 0.03) return;
    const spec = SFX[id];
    const { rate, gain } = vary(spec, this.rnd);
    let take = Math.floor(this.rnd() * spec.takes);
    if (take === this.lastTake[id]) take = (take + 1) % spec.takes;
    this.lastTake[id] = take;
    this.lastPlay[id] = now;
    // A blow taken on the gloves clanks, and only then stings a little.
    if (id === 'hurt' && now - (this.lastPlay.block ?? -1) < 0.03) loud *= 0.35;
    if (id === 'tele') {
      this.dip(this.bedDip, 0.4, 0.2, 0.08);
      this.dip(this.fxDip, 0.6, 0.14, 0.05);
    } else if (id === 'heavy' || id === 'win' || id === 'lose') {
      this.dip(this.bedDip, 0.45, 0.3, 0.2);
    }
    const bus = id === 'tele' ? this.buses.cue : this.buses.effects;
    this.voices.play(this.bank.get(id, take), bus, now + (spec.delay ?? 0), gain * loud, rate);
    this.crowd.excite(spec.hype);
  }

  /** Call every frame. */
  update(s: AudioScene, dt: number): void {
    if (this.muted) return;
    this.react(s, dt);
    this.crowd.update(s, dt);
    this.music.update(s);
  }

  private react(s: AudioScene, dt: number): void {
    const { prev, crowd } = this;
    if (s.rivalDown && !prev.down) {
      this.falling = LANDING;
      crowd.shout('roar', 0.5, 0.08);
      crowd.excite(1);
    }
    if (s.playerDown && !prev.player) {
      this.play('thud');
      crowd.shout('gasp', 0.6, 0.05);
    }
    if (s.scene !== prev.scene) {
      crowd.calm();
      if (s.scene === 'intro') crowd.shout('cheer', 0.3);
      if (s.scene === 'win') crowd.celebrate();
      if (s.scene === 'lose') crowd.shout('gasp', 0.45, 0.1);
    }
    prev.down = s.rivalDown;
    prev.player = s.playerDown;
    prev.scene = s.scene;

    if (s.paused || (s.scene !== 'fight' && s.scene !== 'win')) return;
    if (this.falling > 0) {
      this.falling -= dt * s.rate;
      if (this.falling <= 0) this.play('thud');
    }
    const danger = s.playerDown ? 1 : (s.danger ?? 0);
    this.beat -= dt;
    if (s.scene === 'fight' && danger >= 0.7 && !s.rivalDown && this.beat <= 0) {
      this.beat = 1.25 - 0.55 * danger;
      this.play('heart');
    }
  }
}
