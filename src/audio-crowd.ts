import type { CrowdId } from './audio-kit';
import type { AudioScene } from './audio-scene';
import { Glide, Voices } from './audio-voices';
import type { Bank } from './audio-voices';

/** How loud the hubbub is, 0..1, for a scene and a level of excitement. */
export function crowdLevel(s: AudioScene, hype: number): number {
  if (s.paused) return 0.15;
  if (s.scene === 'title') return 0.25;
  if (s.scene === 'win') return 0.6 + 0.4 * hype;
  if (s.scene === 'lose') return 0.35;
  return Math.min(1, 0.35 + 0.15 * s.tension + 0.5 * hype);
}

/** The audience: a bed that never repeats audibly, plus gasps, cheers and roars. */
export class Crowd {
  readonly voices: Voices;
  private hype = 0;
  private beds: Glide[] = [];
  private low: BiquadFilterNode;
  private bright: Glide;
  private out: GainNode;
  private wander = 0;
  private nextShout = 5;
  private roars: number[] = [];

  constructor(
    private ctx: BaseAudioContext,
    private bank: Bank,
    private rnd: () => number,
    dest: AudioNode,
  ) {
    this.voices = new Voices(ctx, 5);
    this.out = ctx.createGain();
    this.out.connect(dest);
    this.low = ctx.createBiquadFilter();
    this.low.type = 'lowpass';
    this.low.connect(this.out);
    this.bright = new Glide(ctx, this.low.frequency, 900);
  }

  /** The hubbub is two loops, each drifting in level on its own. */
  private addBed(): void {
    const src = this.ctx.createBufferSource();
    const amp = this.ctx.createGain();
    src.buffer = this.bank.get(this.beds.length ? 'bed2' : 'bed1');
    src.loop = true;
    src.connect(amp);
    amp.connect(this.low);
    src.start();
    this.beds.push(new Glide(this.ctx, amp.gain, 0));
  }

  excite(by: number): void {
    this.hype = Math.min(1, this.hype + by);
  }

  shout(id: CrowdId, gain: number, delay = 0): void {
    if (!this.bank.store.ready) return;
    const rate = 0.9 + this.rnd() * 0.22;
    this.voices.play(
      this.bank.get(id, this.rnd() < 0.5 ? 0 : 1),
      this.out,
      this.ctx.currentTime + delay,
      gain,
      rate,
    );
  }

  /** A long celebration: overlapping roars, spread over the next seconds. */
  celebrate(): void {
    this.shout('roar', 0.5);
    this.roars = [1.4 + this.rnd() * 0.5, 3.2 + this.rnd(), 5.6 + this.rnd()];
  }

  calm(): void {
    this.roars = [];
  }

  update(s: AudioScene, dt: number): void {
    if (this.beds.length < 2 && this.bank.store.ready) this.addBed();
    this.hype *= Math.exp(-dt / (s.rivalDown || s.scene === 'win' ? 6 : 1.6));
    const level = crowdLevel(s, this.hype);
    this.bright.to(700 + 1900 * level, 0.25);
    this.wander -= dt;
    if (this.wander <= 0) {
      this.wander = 0.35 + this.rnd() * 0.5;
      for (const b of this.beds) b.to(0.3 * level * (0.6 + 0.8 * this.rnd()), 0.3);
    }
    if (s.paused) return;
    this.roars = this.roars.map((t) => t - dt);
    if (this.roars[0] !== undefined && this.roars[0] <= 0) {
      this.roars.shift();
      this.shout(this.rnd() < 0.6 ? 'roar' : 'cheer', 0.32);
    }
    this.nextShout -= dt;
    if (this.nextShout <= 0) {
      this.nextShout = 3.5 + this.rnd() * 7 - 2.5 * level;
      if (s.scene !== 'lose' && s.rate === 1) this.shout('cheer', 0.08 + 0.12 * level);
    }
  }
}
