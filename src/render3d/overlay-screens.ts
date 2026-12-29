import { formatBoutTime, getRecord, settings } from '../settings';
import { G, O, P } from '../sim/state';
import { clamp } from '../util/math';
import { PLATE_H } from './overlay-intro';
import {
  GOLD,
  GREEN,
  INK,
  RED,
  SOFT,
  WHITE,
  fitSize,
  headline,
  label,
  slab,
  wrap,
} from './overlay-kit';
import type { Ctx } from './overlay-kit';
import { HUD_H } from './overlay-screen';
import type { Layout } from './overlay-screen';

const touch =
  typeof matchMedia !== 'undefined' && matchMedia('(hover: none) and (pointer: coarse)').matches;

/** Prompts blink once a second; with reduced motion they simply stay on. */
const lit = (calm: boolean): boolean => calm || G.time % 1 < 0.7;

const veil = (ctx: Ctx, l: Layout, y0: number, y1: number, top: string, bottom: string): void => {
  const g = ctx.createLinearGradient(0, y0, 0, y1);
  g.addColorStop(0, top);
  g.addColorStop(1, bottom);
  ctx.fillStyle = g;
  ctx.fillRect(0, y0, l.w, y1 - y0);
};

export function drawTitle(ctx: Ctx, l: Layout, calm: boolean): void {
  const mid = l.w / 2;
  veil(ctx, l, 0, 110, 'rgba(4,5,14,.86)', 'rgba(4,5,14,0)');
  veil(ctx, l, l.h - 190, l.h, 'rgba(4,5,14,0)', 'rgba(4,5,14,.94)');

  const logo = fitSize('KNOCKOUT KING', 38, l.w - 40);
  headline(ctx, 'KNOCKOUT KING', mid, 16 + logo / 2, logo, GOLD, 'center', RED);

  // Lower third, built up from the bottom edge. Extra lines appear only where there is room.
  const room = l.w - 2 * Math.max(16, l.side);
  const roomy = l.h > 380;
  let y = l.h - 16;
  if (roomy) {
    label(
      ctx,
      'Dodge late for a perfect counter. Watch your hearts.',
      mid,
      y,
      12,
      SOFT,
      'center',
      room,
      true,
    );
    y -= 24;
  } else y -= 2;
  const prompt = touch ? 'TAP TO FIGHT' : 'PRESS ENTER TO FIGHT';
  if (lit(calm)) headline(ctx, prompt, mid, y, fitSize(prompt, 15, room), WHITE);
  y -= 24;
  const rec = getRecord(O.f.id);
  if (rec.wins > 0) {
    const line = `Best grade ${rec.bestGrade || '-'} · Fastest KO ${formatBoutTime(rec.bestTime)}`;
    label(ctx, line, mid, y, 13, GREEN, 'center', room, true);
    y -= 20;
  } else if (O.f.quote && roomy) {
    const lines = wrap(ctx, `“${O.f.quote}”`, 13, Math.min(room, 420));
    y -= (lines.length - 1) * 16;
    lines.forEach((s, i) => label(ctx, s, mid, y + i * 16, 13, SOFT, 'center', room, true));
    y -= 20;
  }
  if (O.f.title) label(ctx, O.f.title, mid, y, 13, '#a9dcff', 'center', room, true);
  const size = fitSize(`VS ${settings.name}`, 18, room - 24);
  const w = `VS ${settings.name}`.length * size + 36;
  slab(ctx, mid - w / 2, y - 40, w, 28, 8, 8, RED);
  headline(ctx, `VS ${settings.name}`, mid, y - 26, size, WHITE);
}

export function drawBannerText(ctx: Ctx, l: Layout, calm: boolean): void {
  const b = G.banner;
  if (!b) return;
  const p = b.t / b.dur;
  const pop = calm ? 1 : 1 + 0.4 * Math.max(0, 1 - p * 6);
  // Leave room for the pop so the first frames stay on screen too.
  const size = fitSize(b.text, b.size * 1.05, (l.w - 24) / 1.05);
  ctx.save();
  // Low across the ring, clear of the rival's face and of the name plate in the entrance. When you
  // are down the rally meter is there instead, so it moves up.
  const low = Math.min(l.h * 0.68, l.h - PLATE_H - 34);
  ctx.translate(l.w / 2, G.playerDown ? Math.max(HUD_H + 48, l.h * 0.26) : low);
  ctx.globalAlpha = clamp((1 - p) / 0.2, 0, 1);
  const w = b.text.length * size + 44;
  slab(ctx, -w / 2, -size * 0.95, w, size * 1.9, 14, 14, 'rgba(7,8,13,.6)');
  ctx.scale(pop, pop);
  headline(ctx, b.text, 0, 0, size, b.color);
  ctx.restore();
}

/** Ten pips under a count, so how long is left reads at a glance. */
function pips(ctx: Ctx, x: number, y: number, n: number, total: number, on: string): void {
  const step = 18;
  for (let i = 0; i < total; i++)
    slab(
      ctx,
      x + (i - total / 2) * step + 2,
      y,
      step - 4,
      7,
      -2,
      2,
      i < n ? on : 'rgba(255,255,255,.28)',
    );
}

/** A number that lands hard on each count. `since` is seconds since it changed. */
function count(
  ctx: Ctx,
  x: number,
  y: number,
  n: number,
  since: number,
  color: string,
  calm: boolean,
): void {
  const s = calm ? 1 : 1 + 0.5 * Math.max(0, 1 - since * 6) ** 2;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  headline(ctx, String(n), 0, 0, 76, color, 'center', RED);
  ctx.restore();
}

let shown = 0;
let since = 0;

/** The referee's count over a fallen rival, or over you with the rally meter. */
export function drawCounts(ctx: Ctx, l: Layout, dt: number, calm: boolean): void {
  const rival = O.st === 'down';
  const n = rival ? O.count : G.playerDown ? P.count : 0;
  since = n === shown ? since + dt : 0;
  shown = n;
  if (G.scene !== 'fight') return;
  const mid = l.w / 2;
  if (rival) {
    if (n < 1) return;
    // On an upright phone the pause and sound icons have that corner.
    const y = HUD_H + (l.w < l.h ? 122 : Math.max(52, l.h * 0.14));
    // Off to the side: his knocked-out face is the best thing on the screen.
    const x = Math.max(l.w * 0.2, 96);
    count(ctx, x, y, n, since, WHITE, calm);
    pips(ctx, x, y + 48, n, 10, GOLD);
  } else if (G.playerDown) {
    ctx.fillStyle = 'rgba(22,4,14,.5)';
    ctx.fillRect(0, HUD_H, l.w, l.h - HUD_H);
    if (n >= 1) {
      count(ctx, mid, l.h * 0.47, n, since, '#ff7a7a', calm);
      pips(ctx, mid, l.h * 0.47 + 48, n, 10, '#ff7a7a');
    }
    const bw = Math.min(280, l.w - 2 * Math.max(24, l.side + 8));
    const y = l.h - 44;
    slab(ctx, mid - bw / 2 - 4, y - 4, bw + 8, 26, 0, 0, '#000');
    slab(ctx, mid - bw / 2, y, bw, 18, 0, 0, '#2a3148');
    slab(ctx, mid - bw / 2, y, bw * clamp(P.rally, 0, 1), 18, 0, 0, GREEN);
    headline(ctx, 'GET UP!', mid, y - 44, 18, GOLD);
    label(ctx, 'Mash punch or dodge', mid, y - 20, 14, WHITE, 'center', l.w - 2 * l.side, true);
  }
}

export function drawPaused(ctx: Ctx, l: Layout): void {
  const mid = l.w / 2;
  const y = l.h * 0.45;
  ctx.fillStyle = 'rgba(4,6,20,.66)';
  ctx.fillRect(0, 0, l.w, l.h);
  slab(ctx, 0, y - 44, l.w, 88, 0, 0, INK);
  slab(ctx, 0, y - 47, l.w, 3, 0, 0, '#4ea8de');
  slab(ctx, 0, y + 44, l.w, 3, 0, 0, RED);
  headline(ctx, 'PAUSED', mid, y - 10, 32, GOLD, 'center', RED);
  const hint = touch ? 'Tap the ring to resume' : 'Press P or Esc, or click, to resume';
  label(ctx, hint, mid, y + 26, 14, WHITE, 'center', l.w - 24);
}
