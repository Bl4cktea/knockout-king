import * as THREE from 'three';
import { bigText } from '../render/gfx';
import { particleAlpha, parts } from '../sim/fx';
import { G, O, P } from '../sim/state';
import { clamp } from '../util/math';
import { logicalToWorld } from './layout';
import { drawScoreboard } from './overlay-hud';
import { drawEntrance } from './overlay-intro';
import { HUD_H, layoutFor, screenBox } from './overlay-screen';
import { drawBannerText, drawCounts, drawPaused, drawTitle } from './overlay-screens';
import { hudShown } from './overlay-state';

type Ctx = CanvasRenderingContext2D;
const v = new THREE.Vector3();
let last = 0;

/**
 * The transparent 2D layer over the 3D scene: hit words, the attack warning, scoreboard and
 * screens. Effects use the game's 640x480 units at `scale`; the HUD has its own units, laid out for
 * whatever shape the canvas is (see overlay-screen.ts), so `_ox` is no longer needed.
 */
export function drawOverlay(
  ctx: Ctx,
  cam: THREE.Camera,
  scale: number,
  _ox: number,
  calm: boolean,
): void {
  const { width, height } = ctx.canvas;
  const now = performance.now();
  const dt = G.paused ? 0 : Math.min((now - last) / 1000, 0.1);
  last = now;

  const l = layoutFor(screenBox);
  /** Backing pixels per HUD unit. */
  const unit = width / l.w;
  // Upright phones squeeze the 640-wide layout; hit words and warnings must not shrink with it.
  const size = Math.max(scale, unit * 0.85);
  /** Draw in game units at the spot on screen where a 2D-game position now is. */
  const pin = (x: number, y: number): void => {
    logicalToWorld(v, x, y).project(cam);
    ctx.setTransform(size, 0, 0, size, ((v.x + 1) / 2) * width, ((1 - v.y) / 2) * height);
  };

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, width, height);
  const down = O.st === 'down';

  for (const p of parts) {
    // Stars are 3D (see impact.ts), and hit words would float loose once the knockdown camera cuts.
    if (p.k === 's' || (down && p.k === 't')) continue;
    // The game puts the damage of a blocked punch right on top of the word BLOCK.
    const chip = p.k === 't' && p.text?.startsWith('-');
    pin(p.x + (chip ? 62 : 0), p.y);
    ctx.globalAlpha = particleAlpha(p);
    if (p.k === 't') bigText(ctx, p.text ?? '', 0, 0, Math.max(p.size, 17), p.color);
    else {
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(0, 0, p.size * 0.35, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;

  if (P.flash > 0) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = `rgba(255,0,0,${(calm ? 0.07 : 0.28) * (P.flash / 0.45)})`;
    ctx.fillRect(0, 0, width, height);
  }

  if (O.st === 'tele' && G.scene === 'fight') {
    logicalToWorld(v, O.atk === 'L' ? 130 : O.atk === 'R' ? 510 : 440, O.atk === 'S' ? 110 : 190);
    v.project(cam);
    // The warning is never allowed off the edge or under the scoreboard.
    const r = 26 * size;
    const x = clamp(((v.x + 1) / 2) * width, r, width - r);
    const y = clamp(((1 - v.y) / 2) * height, HUD_H * unit + r, height - r);
    ctx.setTransform(size, 0, 0, size, x, y);
    bigText(ctx, '!', 0, 0, 44, O.timer <= 0.22 ? '#7dff9b' : '#ffd23f');
  }

  ctx.setTransform(unit, 0, 0, unit, 0, 0);
  if (G.scene === 'title') drawTitle(ctx, l, calm);
  else {
    // Once the closing banner clears, the page's result card takes over from the scoreboard.
    const over = (G.scene === 'win' || G.scene === 'lose') && !G.banner;
    const shown = G.scene === 'intro' ? hudShown(G.introT) : over ? 0 : 1;
    drawCounts(ctx, l, dt, calm);
    drawScoreboard(ctx, l, dt, calm, shown);
    if (G.scene === 'intro') drawEntrance(ctx, l, calm);
    // The plates already say "round 1", and the referee's count takes the banner's place.
    const said = (G.scene === 'intro' && !G.fightShown) || (down && O.count >= 1);
    if (!said) drawBannerText(ctx, l, calm);
  }
  if (G.paused) drawPaused(ctx, l);
}
