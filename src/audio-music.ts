import { ROOTS } from './audio-kit';
import type { InstrumentId } from './audio-kit';
import type { AudioScene } from './audio-scene';
import { SONGS, notesAt, songFor } from './audio-songs';
import { Glide, Voices } from './audio-voices';
import type { Bank } from './audio-voices';

/** Notes are queued this far ahead, so a slow frame doesn't leave a hole in the music. */
export const AHEAD = 0.25;
const OPEN = 16000;

/** Walks a song's sixteenths on the audio clock. Never returns a time in the past or a step twice. */
export class StepClock {
  step = 0;
  private next = 0;
  private len = 1;

  start(at: number, stepLen: number): void {
    this.step = 0;
    this.next = at;
    this.len = stepLen;
  }

  /** Steps that start before `now + ahead` and were not handed out yet. */
  due(now: number, ahead: number, play: (step: number, at: number) => void): void {
    if (this.next < now) {
      // The page stalled: drop the missed notes and stay on the beat, instead of a burst.
      const missed = Math.ceil((now - this.next) / this.len);
      this.step += missed;
      this.next += missed * this.len;
    }
    while (this.next < now + ahead) {
      play(this.step, this.next);
      this.step++;
      this.next += this.len;
    }
  }
}

export interface MusicPlan {
  song: string;
  /** Tension the layers should follow; -1 is the walk-in, before the tune starts. */
  level: number;
  volume: number;
  /** Everything above this frequency is dulled. */
  cutoff: number;
  /** Seconds of silence before a new song starts, to leave room for a jingle. */
  wait: number;
}

/** What the music should be doing right now. */
export function plan(s: AudioScene): MusicPlan {
  const p: MusicPlan = { song: 'title', level: 1, volume: 1.4, cutoff: OPEN, wait: 0 };
  if (s.scene === 'win') Object.assign(p, { volume: 1, wait: 3 });
  else if (s.scene === 'lose') Object.assign(p, { volume: 0.8, cutoff: 1400, wait: 3 });
  else if (s.scene !== 'title') {
    p.song = songFor(s.rivalId);
    p.level = s.scene === 'intro' ? -1 : s.tension;
    p.volume = 1;
    if (s.paused) Object.assign(p, { volume: 0.3, cutoff: 500 });
    else if (s.playerDown) Object.assign(p, { volume: 0.4, cutoff: 420 });
    else if (s.rate < 1) Object.assign(p, { volume: 0.45, cutoff: 600 });
    else if (s.rivalDown) Object.assign(p, { volume: 0.45, cutoff: 1100 });
  }
  return p;
}

/** Layers come in as soon as tension rises, but leave only once it has clearly dropped. */
export const settle = (now: number, want: number): number =>
  want > now || want < now - 0.15 ? want : now;

/** These ring out naturally instead of being cut at the end of the note. */
const RINGS: readonly InstrumentId[] = ['mallet', 'pluck'];

export class Music {
  readonly voices: Voices;
  private clock = new StepClock();
  private song = '';
  private level = -1;
  private stopped = true;
  private last = '';
  private out: GainNode;
  private volume: Glide;
  private cutoff: Glide;
  private sides: Record<'left' | 'right', AudioNode>;

  constructor(
    private ctx: BaseAudioContext,
    private bank: Bank,
    dest: AudioNode,
  ) {
    this.voices = new Voices(ctx, 48);
    this.out = ctx.createGain();
    const vol = ctx.createGain();
    const low = ctx.createBiquadFilter();
    low.type = 'lowpass';
    this.volume = new Glide(ctx, vol.gain, 0.9);
    this.cutoff = new Glide(ctx, low.frequency, OPEN);
    this.out.connect(low);
    low.connect(vol);
    vol.connect(dest);
    const side = (pan: number): AudioNode => {
      const n = ctx.createStereoPanner();
      n.pan.value = pan;
      n.connect(this.out);
      return n;
    };
    this.sides = { left: side(-0.45), right: side(0.45) };
  }

  /** Fade out at once and forget the song. */
  stop(): void {
    if (this.stopped) return;
    const t = this.ctx.currentTime;
    this.stopped = true;
    this.song = '';
    this.out.gain.cancelScheduledValues(t);
    this.out.gain.setTargetAtTime(0, t, 0.02);
    this.voices.stopAll(t + 0.09);
  }

  update(s: AudioScene): void {
    if (!this.bank.store.ready) return;
    const now = this.ctx.currentTime;
    const p = plan(s);
    this.volume.to(p.volume, 0.08);
    this.cutoff.to(p.cutoff, 0.08);

    // A new bout starts its groove from the top, even against the same rival. The jingles own the
    // end of a bout, so win and lose restart the title tune too.
    const enters = s.scene !== this.last && s.scene !== 'fight';
    if (p.song !== this.song || enters) {
      this.stop();
      this.song = p.song;
      this.stopped = false;
      this.level = p.level;
      const at = now + 0.12 + p.wait;
      this.out.gain.cancelScheduledValues(at);
      this.out.gain.setValueAtTime(1, at);
      this.clock.start(at, 15 / SONGS[p.song]!.bpm);
    }
    this.last = s.scene;

    const song = SONGS[this.song]!;
    this.clock.due(now, AHEAD, (step, at) => {
      if (step % 16 === 0) {
        // The tune enters with its first bar when the walk-in ends.
        if (this.level < 0 && p.level >= 0) step = this.clock.step = 0;
        this.level = settle(this.level, p.level);
      }
      const len = 15 / song.bpm;
      const swing = [0, song.swing / 2, song.swing, song.swing / 2][step % 4]! * len;
      for (const n of notesAt(song, step, this.level)) {
        const root = ROOTS[n.ins];
        const rate = root === undefined || n.midi === undefined ? 1 : 2 ** ((n.midi - root) / 12);
        const cut = root === undefined || RINGS.includes(n.ins) ? undefined : n.len * len * 0.92;
        const to = n.side ? this.sides[n.side] : this.out;
        this.voices.play(this.bank.get(n.ins), to, at + swing, n.gain, rate, cut);
      }
    });
  }
}
