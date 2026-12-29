/** Seconds a hit stays visible as a pale strip before it drains, and how fast it then drains. */
const HOLD = 0.45;
const DRAIN = 0.7;

/** The delayed "how much did that hurt" strip behind a health bar. Values run 0..1. */
export class Trail {
  value = 1;
  private last = 1;
  private hold = 0;

  update(now: number, dt: number, calm: boolean): number {
    if (now < this.last) this.hold = HOLD;
    this.last = now;
    if (now >= this.value) {
      this.value = now; // healing and new bouts are shown at once
      return now;
    }
    this.hold -= dt;
    // Reduced motion: the strip is there, then gone.
    if (this.hold <= 0) this.value = calm ? now : Math.max(now, this.value - DRAIN * dt);
    return this.value;
  }
}

/** A short swell whenever a number changes. Returns the size to draw at, 1 when at rest. */
export class Pop {
  private last = 0;
  private t = 0;

  update(value: number, dt: number, calm: boolean): number {
    if (value > this.last) this.t = 1;
    this.last = value;
    this.t = Math.max(0, this.t - dt * 5);
    return calm ? 1 : 1 + 0.45 * this.t * this.t;
  }
}

/** When the VS entrance arrives, leaves, and hands over to the scoreboard (seconds of G.introT). */
export const VS = { in: 0.28, out: 1.3, gone: 1.55, hud: 1.75 };

const ease = (t: number): number => 1 - (1 - t) ** 3;
const span = (t: number, a: number, b: number): number =>
  Math.max(0, Math.min(1, (t - a) / (b - a)));

/** 0 = off screen, 1 = in place. */
export const vsShown = (t: number): number =>
  t < VS.out ? ease(span(t, 0, VS.in)) : 1 - span(t, VS.out, VS.gone) ** 2;
export const hudShown = (t: number): number => ease(span(t, VS.gone, VS.hud));
