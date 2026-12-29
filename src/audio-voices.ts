import { rateOf } from './audio-kit';
import type { SoundId } from './audio-kit';
import type { SoundStore } from './audio-store';

/** Turns drawn sounds into buffers for one audio context, each only once. */
export class Bank {
  private made = new Map<string, AudioBuffer>();
  constructor(
    private ctx: BaseAudioContext,
    readonly store: SoundStore,
  ) {}

  get(id: SoundId, take = 0): AudioBuffer {
    const key = id + take;
    let b = this.made.get(key);
    if (!b) {
      const data = this.store.get(id, take);
      b = this.ctx.createBuffer(1, data.length, rateOf(id));
      b.getChannelData(0).set(data);
      this.made.set(key, b);
    }
    return b;
  }
}

interface Live {
  src: AudioBufferSourceNode;
  amp: GainNode;
  start: number;
}

/** Plays buffers into one bus and never lets more than `max` of them exist at once. */
export class Voices {
  private live = new Set<Live>();
  constructor(
    private ctx: BaseAudioContext,
    readonly max: number,
  ) {}

  get count(): number {
    return this.live.size;
  }

  /** `len` cuts the sound short with a quick fade; leave it out to let it ring. */
  play(buf: AudioBuffer, to: AudioNode, at: number, gain: number, rate = 1, len?: number): void {
    if (this.live.size >= this.max) this.dropOldest();
    const { ctx } = this;
    const src = ctx.createBufferSource();
    const amp = ctx.createGain();
    src.buffer = buf;
    src.playbackRate.value = rate;
    amp.gain.setValueAtTime(gain, at);
    src.connect(amp);
    amp.connect(to);
    const v: Live = { src, amp, start: at };
    src.onended = () => this.forget(v);
    src.start(at);
    if (len !== undefined && len < buf.duration / rate) {
      amp.gain.setValueAtTime(gain, at + len);
      amp.gain.linearRampToValueAtTime(0, at + len + 0.03);
      src.stop(at + len + 0.04);
    }
    this.live.add(v);
  }

  /** End everything by time `at`, including notes queued for later. */
  stopAll(at: number): void {
    for (const v of this.live) v.src.stop(at);
  }

  private forget(v: Live): void {
    if (!this.live.delete(v)) return;
    v.src.disconnect();
    v.amp.disconnect();
  }

  private dropOldest(): void {
    let old: Live | undefined;
    for (const v of this.live) if (!old || v.start < old.start) old = v;
    if (!old) return;
    old.src.stop();
    this.forget(old);
  }
}

/** A setting that glides to its target. Only a real change reaches the audio thread. */
export class Glide {
  private goal: number;
  constructor(
    private ctx: BaseAudioContext,
    private param: AudioParam,
    initial: number,
  ) {
    param.value = initial;
    this.goal = initial;
  }

  /** Mostly there after `tau` seconds, fully after about four times that. */
  to(value: number, tau: number): void {
    if (Math.abs(value - this.goal) <= Math.abs(this.goal) * 0.02) return;
    this.goal = value;
    this.param.setTargetAtTime(value, this.ctx.currentTime, tau);
  }
}
