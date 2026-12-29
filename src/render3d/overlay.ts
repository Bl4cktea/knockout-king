import * as THREE from 'three';
import { H, W } from '../config';
import { bigText, drawStar } from '../render/gfx';
import { drawBanner, drawHUD, drawOverlays, drawPause } from '../render/hud';
import { particleAlpha, parts } from '../sim/fx';
import { G, O, P } from '../sim/state';
import { logicalToWorld } from './layout';

type Ctx = CanvasRenderingContext2D;
const v = new THREE.Vector3();

/**
 * The transparent 2D layer over the 3D scene: the game's own HUD, banners and hit words. `scale` and
 * `ox` place the 640x480 layout in the middle of the canvas, exactly as in the 2D view.
 */
export function drawOverlay(
  ctx: Ctx,
  cam: THREE.Camera,
  scale: number,
  ox: number,
  calm: boolean,
): void {
  const { width, height } = ctx.canvas;
  const home = (): void => ctx.setTransform(scale, 0, 0, scale, ox, 0);
  /** Draw in logical units at the spot on screen where a 2D-game position now is. */
  const pin = (x: number, y: number): void => {
    logicalToWorld(v, x, y).project(cam);
    ctx.setTransform(scale, 0, 0, scale, ((v.x + 1) / 2) * width, ((1 - v.y) / 2) * height);
  };
  /** The HUD's panels stop at the 4:3 edges; carry them on across a wider screen. */
  const sides = (style: string | CanvasGradient, y0: number, y1: number): void => {
    if (ox <= 0) return;
    ctx.fillStyle = style;
    ctx.fillRect(-ox / scale, y0, ox / scale, y1 - y0);
    ctx.fillRect(W, y0, ox / scale, y1 - y0);
  };
  const fade = (y0: number, y1: number, top: string, bottom: string): void => {
    const g = ctx.createLinearGradient(0, y0, 0, y1);
    g.addColorStop(0, top);
    g.addColorStop(1, bottom);
    sides(g, y0, y1);
  };

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, width, height);
  const down = O.st === 'down';

  for (const p of parts) {
    if (p.k === 's' && down) continue; // the 3D camera has moved away from where these fly
    pin(p.x, p.y);
    ctx.globalAlpha = particleAlpha(p);
    if (p.k === 's') drawStar(ctx, 0, 0, p.size, p.color);
    else if (p.k === 't') bigText(ctx, p.text ?? '', 0, 0, p.size, p.color);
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
    pin(O.atk === 'L' ? 130 : O.atk === 'R' ? 510 : 440, O.atk === 'S' ? 110 : 190);
    bigText(ctx, '!', 0, 0, 44, O.timer <= 0.22 ? '#7dff9b' : '#ffd23f');
  }

  home();
  if (G.scene === 'title') {
    fade(0, 135, 'rgba(0,0,10,.82)', 'rgba(0,0,10,0)');
    fade(355, H, 'rgba(0,0,10,0)', 'rgba(0,0,10,.88)');
  } else {
    if (G.playerDown && G.scene === 'fight') sides('rgba(10, 4, 24, 0.55)', 56, H);
    sides('rgba(0,0,0,.68)', 0, 56);
    drawHUD(ctx);
  }
  // The referee's count takes the banner's place, or they would print on top of each other.
  if (!(down && O.count >= 1)) drawBanner(ctx);
  // The page's own victory card covers a win.
  if (G.scene !== 'win') drawOverlays(ctx);
  if (G.paused) {
    sides('rgba(4,6,26,.72)', 0, H);
    drawPause(ctx);
  }
}
