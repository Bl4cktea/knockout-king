import { FONT } from '../config';
import { oppExpr, playerExpr } from '../render/expr';
import { drawStar } from '../render/gfx';
import { formatBoutTime, settings } from '../settings';
import { G, O, P, looks } from '../sim/state';
import { clamp } from '../util/math';
import {
  BLUE,
  GOLD,
  GREEN,
  INK,
  RED,
  WHITE,
  headline,
  heart,
  label,
  portrait,
  slab,
} from './overlay-kit';
import type { Ctx } from './overlay-kit';
import { HUD_H } from './overlay-screen';
import type { Layout } from './overlay-screen';
import { Pop, Trail } from './overlay-state';

const LEAN = 5;
const you = new Trail();
const foe = new Trail();
const combo = new Pop();

/** A leaning health bar. `dir` 1 empties towards the left edge, -1 towards the right. */
function bar(
  ctx: Ctx,
  x: number,
  y: number,
  w: number,
  h: number,
  pct: number,
  trail: number,
  color: string,
  dir: 1 | -1,
): void {
  const lean = LEAN * dir;
  const piece = (from: number, to: number, y0: number, h0: number, fill: string): void => {
    if (to <= from) return;
    const a = dir > 0 ? x + w * from : x + w * (1 - to);
    const b = dir > 0 ? x + w * to : x + w * (1 - from);
    const at = (yy: number): number => (lean * (y + h - yy)) / h - lean;
    ctx.beginPath();
    ctx.moveTo(a + at(y0), y0);
    ctx.lineTo(b + at(y0), y0);
    ctx.lineTo(b + at(y0 + h0), y0 + h0);
    ctx.lineTo(a + at(y0 + h0), y0 + h0);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  };
  piece(-2 / w, 1 + 2 / w, y - 2, h + 4, '#000');
  piece(0, 1, y, h, '#3a1620');
  piece(pct, trail, y, h, '#fff1c9');
  piece(0, pct, y, h, pct < 0.25 ? '#ffb000' : color);
  piece(0, pct, y, h * 0.32, 'rgba(255,255,255,.32)');
}

/** The scoreboard across the top. `shown` slides it in after the entrance. */
export function drawScoreboard(
  ctx: Ctx,
  l: Layout,
  dt: number,
  calm: boolean,
  shown: number,
): void {
  const myHp = clamp(P.hp / 100, 0, 1);
  const hisHp = clamp(O.hp / O.maxhp, 0, 1);
  const myTrail = you.update(myHp, dt, calm);
  const hisTrail = foe.update(hisHp, dt, calm);
  const pop = combo.update(P.combo, dt, calm);
  if (shown <= 0) return;

  ctx.save();
  if (calm) ctx.globalAlpha = shown;
  else ctx.translate(0, (shown - 1) * (HUD_H + 8));

  const x0 = l.hudX;
  const x1 = x0 + l.hudW;
  const mid = l.w / 2;
  const inner = 45; // half the clock plate
  const full = l.hudW >= l.w - 1;
  // Corner plates: blue for you, red for the rival. On a wide screen their outer ends lean too.
  const outer = full ? 0 : 10;
  slab(ctx, x0 - outer, 0, mid - inner - x0 + outer, HUD_H, outer, 12, INK);
  slab(ctx, mid + inner, 0, x1 - mid - inner + outer, HUD_H, 12, outer, INK);
  slab(ctx, x0, HUD_H - 3, mid - inner - x0 - 11.4, 3, 0.6, 0.6, BLUE);
  slab(ctx, mid + inner + 11.4, HUD_H - 3, x1 - mid - inner - 11.4, 3, 0.6, 0.6, RED);
  // The clock plate runs parallel to its neighbours.
  slab(ctx, mid - inner + 3, 0, inner * 2 - 6, HUD_H, -12, -12, INK);

  portrait(ctx, looks.player.face, playerExpr(), x0 + 26, 30, 21, '#4ea8de', P.flash * 4);
  portrait(ctx, looks.opp.face, oppExpr(), x1 - 26, 30, 21, '#ff5a68', O.flash * 4, 1 - hisHp);

  const left = x0 + 55;
  const right = x1 - 55;
  const bw = mid - inner - 7 - left;

  label(ctx, 'YOU', left - 2, 13, 13, '#a9dcff', 'left');
  label(ctx, String(P.score).padStart(6, '0'), left + bw, 13, 12.5, GOLD, 'right');
  label(ctx, settings.name, right + 2, 13, 13, '#ffc2c2', 'right', bw);
  bar(ctx, left, 23, bw, 14, myHp, myTrail, P.winded ? '#ff7eb6' : '#38d17a', 1);
  bar(ctx, right - bw, 23, bw, 14, hisHp, hisTrail, '#ff5a4d', -1);

  const pink = '#ff9ccb';
  heart(ctx, left + 4, 49, 6, P.winded ? pink : '#ff5d6c');
  const hearts = P.winded ? 'WINDED!' : `${P.hearts}/${P.maxHearts}`;
  label(ctx, hearts, left + 15, 49.5, 13, P.winded ? pink : WHITE, 'left');
  label(ctx, `KD ${O.downs}/2`, right + 2, 49.5, 13, O.downs > 0 ? GOLD : WHITE, 'right');

  ctx.font = `12px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillStyle = WHITE;
  ctx.fillText(formatBoutTime(G.boutTime), mid, 17);
  for (let i = 0; i < 3; i++)
    drawStar(ctx, mid + (i - 1) * 19, 41, 8.5, i < P.stars ? GOLD : '#3a3f66');

  // Moments: a tag that drops out from under your own corner.
  const tagY = HUD_H + 17;
  if (P.counterWin > 0) {
    slab(ctx, x0, HUD_H + 4, 122, 26, 0, 8, INK);
    slab(ctx, x0, HUD_H + 27, 114 * clamp(P.counterWin / 1.4, 0, 1), 3, 0, 1, GREEN);
    headline(ctx, 'COUNTER!', x0 + 10, tagY - 1, 12, GREEN, 'left');
  } else if (P.combo >= 2) {
    ctx.save();
    ctx.translate(x0 + 12, tagY + 3);
    ctx.scale(pop, pop);
    headline(ctx, `x${P.combo}`, 0, 0, 20, GOLD, 'left', RED);
    ctx.restore();
    headline(ctx, 'COMBO', x0 + 22 + String(P.combo).length * 20 + 14, tagY + 6, 11, WHITE, 'left');
  }
  if (P.downs > 0) {
    slab(ctx, mid - 50, HUD_H, 100, 20, 6, 6, INK);
    const n = 2 - P.downs;
    label(ctx, `RALLIES ${n} LEFT`, mid, HUD_H + 10, 12, '#ffb0b0', 'center', 88);
  }
  ctx.restore();
}
