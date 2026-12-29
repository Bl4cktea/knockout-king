import { afterEach, describe, expect, it, vi } from 'vitest';
import { Engine, clipCurve, vary } from '../src/audio-engine';
import { SFX, draw } from '../src/audio-kit';
import type { SfxId } from '../src/audio-kit';
import { AHEAD, StepClock, plan, settle } from '../src/audio-music';
import type { AudioScene } from '../src/audio-scene';
import { SoundStore } from '../src/audio-store';
import { SONGS, notesAt, songFor } from '../src/audio-songs';
import { ROSTER } from '../src/fighters/champ';
import { settings } from '../src/settings';

const scene = (over: Partial<AudioScene> = {}): AudioScene => ({
  scene: 'fight',
  paused: false,
  rivalId: 'gabby',
  rivalDown: false,
  playerDown: false,
  counter: false,
  tension: 0,
  rate: 1,
  ...over,
});

class Param {
  value = 1;
  setValueAtTime = (v: number): void => void (this.value = v);
  setTargetAtTime = (v: number): void => void (this.value = v);
  linearRampToValueAtTime = (): void => {};
  cancelScheduledValues = (): void => {};
}

/** Just enough of an AudioContext to record what gets played and when. */
class FakeCtx {
  currentTime = 0;
  sampleRate = 8000;
  state = 'running';
  destination = {};
  started: { at: number; made: number; buf: unknown; rate: number }[] = [];
  live = new Set<{ end: number; onended?: () => void }>();

  private node(extra: object = {}): object {
    return { connect: () => {}, disconnect: () => {}, gain: new Param(), ...extra };
  }
  createGain = () => this.node();
  createWaveShaper = () => this.node();
  createBiquadFilter = () => this.node({ frequency: new Param() });
  createStereoPanner = () => this.node({ pan: new Param() });
  createDynamicsCompressor = () =>
    this.node(
      Object.fromEntries(
        ['threshold', 'knee', 'ratio', 'attack', 'release'].map((k) => [k, new Param()]),
      ),
    );
  createBuffer = (_: number, n: number, rate: number) => ({
    duration: n / rate,
    getChannelData: () => new Float32Array(n),
  });
  createBufferSource = () => {
    const src = this.node({
      playbackRate: new Param(),
      loop: false,
      end: Infinity,
      start: (at = this.currentTime) => {
        const s = src as unknown as { buffer: { duration: number }; loop: boolean; end: number };
        s.end = s.loop ? Infinity : at + s.buffer.duration;
        const rate = (src as unknown as { playbackRate: Param }).playbackRate.value;
        this.started.push({ at, made: this.currentTime, buf: s.buffer, rate });
        this.live.add(src);
      },
      stop: (at = this.currentTime) => {
        src.end = Math.min(src.end, at);
      },
    }) as { end: number; onended?: () => void };
    return src;
  };
  resume = () => Promise.resolve();
  suspend = () => Promise.resolve();

  advance(dt: number): void {
    this.currentTime += dt;
    for (const s of [...this.live]) {
      if (s.end > this.currentTime) continue;
      this.live.delete(s);
      s.onended?.();
    }
  }
}

// Drawn once for all tests.
vi.setConfig({ testTimeout: 30000 }); // drawing them all takes a while on a busy machine
const drawn = new Map<string, Float32Array<ArrayBuffer>>();
const store = new SoundStore();
store.get = (id, take) => {
  const d = drawn.get(id + take) ?? draw(id, take);
  drawn.set(id + take, d);
  return d;
};

function setup() {
  const ctx = new FakeCtx();
  const engine = new Engine(ctx as unknown as BaseAudioContext, store);
  const run = (sec: number, s: AudioScene): void => {
    for (let i = 0; i < Math.round(sec * 60); i++) {
      engine.update(s, 1 / 60);
      ctx.advance(1 / 60);
    }
  };
  return { ctx, engine, run };
}

afterEach(() => {
  settings.muted = false;
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe('sound effects', () => {
  it('has every sound the simulation and page ask for', () => {
    const files = import.meta.glob(['../src/sim/*.ts', '../src/ui.ts'], {
      query: '?raw',
      import: 'default',
      eager: true,
    });
    const used = new Set(
      Object.values(files as Record<string, string>).flatMap((f) =>
        [...f.matchAll(/sfx\.(\w+)\(/g)].map((m) => m[1]!),
      ),
    );
    expect(used.size).toBeGreaterThan(14);
    for (const id of used) expect(Object.keys(SFX)).toContain(id);
  });

  it('draws every take as a finite sound that fills its range and ends quietly', () => {
    for (const id of Object.keys(SFX) as SfxId[]) {
      for (let take = 0; take < SFX[id].takes; take++) {
        const d = store.get(id, take);
        let peak = 0;
        for (const x of d) peak = Math.max(peak, Number.isFinite(x) ? Math.abs(x) : Infinity);
        expect(peak, id).toBeCloseTo(1, 3);
        expect(Math.abs(d.at(-1)!), id).toBeLessThan(0.01);
      }
    }
  });

  it('varies hits within their limits, and never the attack warning', () => {
    for (let i = 0; i < 300; i++) {
      for (const spec of Object.values(SFX)) {
        const v = vary(spec, Math.random);
        expect(Math.abs(12 * Math.log2(v.rate))).toBeLessThanOrEqual(spec.semis + 1e-9);
        expect(Math.abs(20 * Math.log10(v.gain / spec.gain))).toBeLessThanOrEqual(spec.db + 1e-9);
      }
    }
    expect(vary(SFX.tele, Math.random)).toEqual({ rate: 1, gain: SFX.tele.gain });
    expect(SFX.tele.takes).toBe(1);
  });

  it('never plays the same punch recording twice running', () => {
    const { ctx, engine } = setup();
    for (let i = 0; i < 40; i++) {
      engine.play('punch');
      ctx.advance(0.3);
    }
    for (let i = 1; i < 40; i++) expect(ctx.started[i]!.buf).not.toBe(ctx.started[i - 1]!.buf);
  });
});

describe('limiter', () => {
  it('leaves normal levels alone and can never reach full scale', () => {
    const c = clipCurve();
    const at = (x: number): number => c[Math.round(((x + 1) / 2) * (c.length - 1))]!;
    expect(at(0.5)).toBeCloseTo(0.5, 5);
    expect(at(0)).toBe(0);
    for (const y of c) expect(Math.abs(y)).toBeLessThan(0.96);
  });
});

describe('music clock', () => {
  it('hands out each step once, in order, and never in the past, even after a stall', () => {
    const clock = new StepClock();
    clock.start(0.1, 0.11);
    let now = 0;
    const seen: number[] = [];
    for (let i = 0; i < 500; i++) {
      now += i % 90 === 89 ? 3 + Math.random() : Math.random() * 0.05;
      clock.due(now, AHEAD, (step, at) => {
        expect(at).toBeGreaterThanOrEqual(now);
        expect(at).toBeLessThan(now + AHEAD);
        expect(at).toBeCloseTo(0.1 + step * 0.11, 6); // still on the beat
        seen.push(step);
      });
    }
    expect(new Set(seen).size).toBe(seen.length);
    expect(seen).toEqual([...seen].sort((a, b) => a - b));
  });

  it('adds layers at once but drops them only after a clear fall in tension', () => {
    expect(settle(0.3, 0.4)).toBe(0.4);
    expect(settle(0.4, 0.3)).toBe(0.4);
    expect(settle(0.4, 0.2)).toBe(0.2);
  });
});

describe('songs', () => {
  it('gives every rival a groove of their own, and visitors a fallback', () => {
    for (const f of ROSTER) expect(songFor(f.id)).toBe(f.id);
    for (const id of ['challenger', 'title', 'constructor', '']) expect(songFor(id)).toBe('gabby');
  });

  it('is well formed: whole bars, known notes, playable pitches', () => {
    for (const [name, song] of Object.entries(SONGS)) {
      const bars = song.roots.length;
      expect(song.kinds.length, name).toBe(bars);
      for (const tr of song.tracks) {
        expect(tr.pat.length % 16, `${name} ${tr.ins} ${tr.pat}`).toBe(0);
        expect(tr.pat, name).toMatch(tr.base === undefined ? /^[xo.]+$/ : /^[0-9a-z.-]+$/);
      }
      for (let step = 0; step < 128; step++) {
        for (const n of notesAt(song, step, 1)) {
          expect(n.len).toBeGreaterThan(0);
          if (n.midi !== undefined) {
            expect(n.midi, `${name} ${n.ins}`).toBeGreaterThanOrEqual(31);
            expect(n.midi, `${name} ${n.ins}`).toBeLessThanOrEqual(98);
          }
        }
      }
    }
  });

  it('builds up with tension', () => {
    for (const song of Object.values(SONGS)) {
      const count = (level: number): number => {
        let n = 0;
        for (let i = 0; i < 128; i++) n += notesAt(song, i, level).length;
        return n;
      };
      expect(count(-1)).toBeGreaterThan(0);
      expect(count(0)).toBeGreaterThan(count(-1));
      expect(count(1)).toBeGreaterThanOrEqual(count(0));
    }
  });

  it('is quieter and duller in slow motion, on knockdowns and when paused', () => {
    const open = plan(scene());
    for (const over of [
      { rate: 0.16 },
      { rivalDown: true },
      { playerDown: true },
      { paused: true },
    ]) {
      const p = plan(scene(over));
      expect(p.volume).toBeLessThan(open.volume * 0.6);
      expect(p.cutoff).toBeLessThan(open.cutoff / 5);
    }
  });

  it('leaves room for the win and lose jingles', () => {
    for (const s of ['win', 'lose'] as const) {
      expect(plan(scene({ scene: s })).wait).toBeGreaterThanOrEqual(draw(s, 0).length / 44100);
    }
  });
});

describe('engine', () => {
  it('never starts a sound in the past, through a whole bout with a stall', () => {
    const { ctx, run } = setup();
    run(3, scene({ scene: 'title' }));
    run(2, scene({ scene: 'intro' }));
    run(5, scene({ tension: 0.9 }));
    ctx.advance(7);
    const before = ctx.started.length;
    run(1 / 60, scene());
    expect(ctx.started.length - before).toBeLessThan(45); // no burst of missed notes
    run(3, scene({ rivalDown: true, rate: 0.2 }));
    run(6, scene({ scene: 'win' }));
    for (const s of ctx.started) expect(s.at).toBeGreaterThanOrEqual(s.made);
  });

  it('keeps the number of players bounded in the busiest fight', () => {
    const { ctx, engine, run } = setup();
    const ids = Object.keys(SFX) as SfxId[];
    let most = 0;
    for (let i = 0; i < 600; i++) {
      engine.play(ids[i % ids.length]!);
      run(1 / 60, scene({ rivalId: 'champ', tension: 1, danger: 1 }));
      most = Math.max(most, ctx.live.size);
    }
    expect(most).toBeLessThanOrEqual(20 + 48 + 5 + 2);
  });

  it('starts a rematch once, without the old groove underneath', () => {
    const { ctx, engine, run } = setup();
    run(4, scene());
    run(1 / 60, scene({ scene: 'intro' }));
    ctx.advance(0.1);
    const left = engine.music.voices.count;
    run(1, scene({ scene: 'intro' }));
    expect(left).toBeLessThan(12);
    expect(engine.music.voices.count).toBeLessThan(30);
    const { ctx: fresh, run: runFresh } = setup();
    runFresh(1, scene({ scene: 'intro' }));
    const from = ctx.currentTime - 1;
    expect(ctx.started.filter((s) => s.made >= from - 0.01).length).toBeLessThanOrEqual(
      fresh.started.length + 3,
    );
  });

  it('goes silent when muted and brings the music back', () => {
    const { ctx, engine, run } = setup();
    run(2, scene());
    engine.setMuted(true);
    expect(engine.out.gain.value).toBe(0);
    const n = ctx.started.length;
    engine.play('heavy');
    run(2, scene());
    expect(ctx.started.length).toBe(n);
    expect(engine.music.voices.count).toBe(0);
    engine.setMuted(false);
    run(1, scene());
    expect(engine.out.gain.value).toBe(1);
    expect(engine.music.voices.count).toBeGreaterThan(0);
  });
});

describe('live audio', () => {
  it('does nothing, safely, without an AudioContext', async () => {
    const { ac, sfx, updateAudio } = await import('../src/audio');
    expect(ac()).toBeNull();
    updateAudio(scene(), 1 / 60);
    for (const play of Object.values(sfx)) play();
  });

  it('stays quiet while locked or hidden and pauses the clock when the tab is hidden', async () => {
    const ctx = new FakeCtx();
    const suspend = vi.spyOn(ctx, 'suspend');
    const resume = vi.spyOn(ctx, 'resume');
    let onChange = (): void => {};
    const doc = { hidden: false, addEventListener: (_: string, f: () => void) => (onChange = f) };
    vi.stubGlobal('document', doc);
    // prettier-ignore
    vi.stubGlobal('window', { AudioContext: function () { return ctx; } });
    const { ac, sfx, updateAudio } = await import('../src/audio');
    updateAudio(scene(), 1 / 60);
    expect(ctx.started).toHaveLength(0);

    ac();
    updateAudio(scene(), 1 / 60);
    sfx.punch();
    const n = ctx.started.length;
    expect(n).toBeGreaterThan(0);

    doc.hidden = true;
    onChange();
    expect(suspend).toHaveBeenCalledOnce();
    ctx.state = 'suspended';
    sfx.heavy();
    updateAudio(scene(), 1 / 60);
    expect(ctx.started).toHaveLength(n);

    doc.hidden = false;
    onChange();
    expect(resume).toHaveBeenCalledOnce();
  });
});
