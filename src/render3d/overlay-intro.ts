import { ROSTER } from '../fighters/champ';
import { formatBoutTime, getRecord, settings } from '../settings';
import { G, O, looks } from '../sim/state';
import {
  GOLD,
  RED,
  SOFT,
  WHITE,
  fitSize,
  headline,
  label,
  portrait,
  slab,
  wrap,
} from './overlay-kit';
import type { Ctx } from './overlay-kit';
import type { Layout } from './overlay-screen';
import { vsShown } from './overlay-state';

/** Height of a name plate. Two of them leave the middle third of every supported screen clear. */
export const PLATE_H = 96;

/** What the announcer would say about you, from your circuit record. */
export function yourTitle(beaten: number): string {
  if (beaten >= ROSTER.length) return 'Undisputed Knockout King';
  return beaten === 0 ? 'Unranked challenger' : `${beaten} of ${ROSTER.length} rivals beaten`;
}

function historyLine(): string {
  const r = getRecord(O.f.id);
  if (r.wins === 0) return 'First meeting';
  return `${r.wins} ${r.wins === 1 ? 'win' : 'wins'} here · Best KO ${formatBoutTime(r.bestTime)}`;
}

/** Name plates for the walk-in: the rival across the top, you across the bottom. */
export function drawEntrance(ctx: Ctx, l: Layout, calm: boolean): void {
  const shown = vsShown(G.introT);
  if (shown <= 0) return;
  const away = calm ? 0 : (1 - shown) * l.w;
  ctx.save();
  if (calm) ctx.globalAlpha = shown;
  const h = Math.min(PLATE_H, l.h / 3 - 4);
  const r = h * 0.41;

  // Rival, from the right.
  ctx.save();
  ctx.translate(away, 0);
  slab(ctx, -20, 0, l.w + 40, h, 0, 0, 'rgba(58,10,20,.88)');
  slab(ctx, -20, h - 4, l.w + 40, 4, 0, 0, RED);
  const edge = l.w - l.top - 10;
  portrait(ctx, looks.opp.face, 'taunt', edge - r, h / 2 - 1, r, '#ff5a68');
  headline(ctx, 'VS', 16 + l.top, h * 0.4, 32, GOLD, 'left', RED);
  label(ctx, 'ROUND 1', 14 + l.top, h * 0.78, 12, WHITE, 'left');
  const tx = edge - r * 2 - 12;
  const room = tx - 96 - l.top;
  headline(ctx, settings.name, tx, 20, fitSize(settings.name, 18, room), WHITE, 'right');
  label(ctx, O.f.title ?? 'Contender', tx, 41, 13, '#ffc2c2', 'right', room);
  if (O.f.quote)
    wrap(ctx, `“${O.f.quote}”`, 12, room)
      .slice(0, 3)
      .forEach((s, i, all) =>
        label(ctx, s, tx, (all.length > 2 ? 57 : 60) + i * 13.5, 12, SOFT, 'right', room),
      );
  ctx.restore();

  // You, from the left.
  ctx.translate(-away, l.h - h);
  slab(ctx, -20, 0, l.w + 40, h, 0, 0, 'rgba(8,30,52,.88)');
  slab(ctx, -20, 0, l.w + 40, 4, 0, 0, '#4ea8de');
  const px = l.side + 10 + r;
  portrait(ctx, looks.player.face, 'wind', px, h / 2 + 1, r, '#4ea8de');
  const bx = px + r + 14;
  const width = l.w - bx - l.side - 12;
  const beaten = ROSTER.filter((f) => getRecord(f.id).wins > 0).length;
  const name = settings.playerName;
  headline(ctx, name, bx, 26, fitSize(name, 18, width), WHITE, 'left');
  label(ctx, yourTitle(beaten), bx, 51, 13, '#a9dcff', 'left', width);
  label(ctx, historyLine(), bx, 71, 13, SOFT, 'left', width);
  ctx.restore();
}
