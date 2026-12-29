import { ROSTER } from './fighters/champ';
import type { FighterData, Grade } from './fighters/types';
import { formatBoutTime, isReducedMotion, settings } from './settings';
import { G, O, P } from './sim/state';
import { renderMiniPortrait } from './ui-portrait';

const el = <T extends HTMLElement>(id: string): T => {
  const e = document.getElementById(id);
  if (!e) throw new Error(`Missing #${id}`);
  return e as T;
};

/** Who comes after `id` on the circuit. Null after the champion and for shared challengers. */
export function rivalAfter(id: string): FighterData | null {
  const i = ROSTER.findIndex((f) => f.id === id);
  return i < 0 ? null : (ROSTER[i + 1] ?? null);
}

const COUNT_TIME = 0.9;
/** Share of a stat to show `t` seconds after its card appears: quick at first, then settling. */
export const countUp = (t: number): number =>
  1 - (1 - Math.max(0, Math.min(1, t / COUNT_TIME))) ** 3;

/** One useful thing to try next time, picked from how the bout went. */
export function lossTip(b: { downs: number; combo: number; hearts: number }): string {
  if (b.downs === 1) return 'You had him down once. One more knockdown wins it.';
  if (b.hearts <= 0) return 'Punches into his guard cost hearts. Wait for him to miss, then swing.';
  if (b.combo < 3) return 'Dodge first, then punch. He is wide open right after he misses.';
  return 'Dodge at the last moment for a counter that hits much harder.';
}

type Stat = readonly [name: string, value: number, show: (n: number) => string];
const whole = (n: number): string => String(Math.round(n));

function boutStats(): Stat[] {
  return [
    ['Score', P.score, whole],
    ['Time', G.boutTime, formatBoutTime],
    ['Best combo', P.maxCombo, (n) => `×${Math.round(n)}`],
    ['Knockdowns', O.downs, (n) => `${Math.round(n)}/2`],
  ];
}

/** A result card: shows itself, counts its stats up and takes keyboard focus. */
class Card {
  private shown = false;
  private since = 0;
  private counting = false;
  private cells: { row: HTMLElement; out: HTMLElement; stat: Stat }[] = [];

  constructor(
    private root: HTMLElement,
    private list: HTMLElement,
    private fill: () => void,
  ) {}

  sync(show: boolean): void {
    if (show !== this.shown) {
      this.shown = show;
      this.root.hidden = !show;
      if (show) this.open();
    }
    if (!this.counting) return;
    const t = (performance.now() - this.since) / 1000;
    const part = isReducedMotion() ? 1 : countUp(t);
    for (const { out, stat } of this.cells) out.textContent = stat[2](stat[1] * part);
    this.counting = part < 1;
  }

  private open(): void {
    this.fill();
    this.cells = boutStats().map((stat) => {
      const row = document.createElement('div');
      const name = document.createElement('dt');
      name.textContent = stat[0];
      const value = document.createElement('dd');
      // Screen readers get the final figure; only the eye sees it run up.
      const said = document.createElement('span');
      said.className = 'sr-only';
      said.textContent = stat[2](stat[1]);
      const out = document.createElement('span');
      out.setAttribute('aria-hidden', 'true');
      value.append(said, out);
      row.append(name, value);
      return { out, stat, row };
    });
    this.list.replaceChildren(...this.cells.map((c) => c.row));
    this.since = performance.now();
    this.counting = true;
    // Focus the card, not a button: a player still mashing keys can't skip it by accident, Enter
    // keeps meaning "rematch", and one Tab reaches the first button.
    this.root.focus({ preventScroll: true });
  }
}

const GRADE_SAID: Record<Grade, string> = {
  S: 'Flawless',
  A: 'Dominant',
  B: 'Solid',
  C: 'Survived',
};

/** The win and lose cards over the ring. Returns their per-frame sync. */
export function initResults(): () => void {
  const grade = el('victory-grade');
  const next = el<HTMLButtonElement>('victory-next');
  const tease = el('victory-tease');
  const teaseFace = el<HTMLCanvasElement>('victory-tease-face');
  const teaseText = el('victory-tease-text');
  const bezel = el('c').parentElement;

  const win = new Card(el('victory-overlay'), el('victory-stats'), () => {
    const g = G.lastGrade || 'A';
    grade.dataset.grade = g;
    grade.textContent = g;
    el('victory-rival').textContent = `${settings.name} defeated`;
    el('victory-grade-text').textContent = `Grade ${g} · ${GRADE_SAID[g]}`;
    el('victory-record').hidden = !G.newRecord;
    const rival = rivalAfter(G.selectedFighter.id);
    const champ = G.selectedFighter.id === ROSTER[ROSTER.length - 1]?.id;
    next.textContent = champ ? 'Defend the title' : 'Next rival';
    // A shared challenger is a one-off bout: there is no "next", only a rematch.
    next.hidden = !rival && !champ;
    tease.hidden = !rival;
    if (rival) {
      renderMiniPortrait(teaseFace, rival.look.face, false, 40);
      teaseText.textContent = `Next: ${rival.name}, ${rival.title?.split('·')[0]?.trim() ?? ''}`;
    }
  });

  const lose = new Card(el('defeat-overlay'), el('defeat-stats'), () => {
    el('defeat-rival').textContent = `${settings.name} wins by knockout`;
    el('defeat-tip').textContent = lossTip({ downs: O.downs, combo: P.maxCombo, hearts: P.hearts });
  });

  return () => {
    const done = !G.banner && !G.paused;
    win.sync(G.scene === 'win' && done);
    // The 2D view paints its own "you lose" panel.
    lose.sync(G.scene === 'lose' && done && !!bezel?.hasAttribute('data-3d'));
  };
}
