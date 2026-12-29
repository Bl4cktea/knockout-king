import type { FaceConfig } from './face/config';
import { drawFace } from './face/draw';
import { bodyTone } from './face/palette';
import type { Look } from './fighters/types';
import { NEUTRAL_POSE, drawBoxer } from './render/opponent';

const LOCKED_FILL = '#05060a';

/** A small round portrait. A rival who is still locked shows only as a silhouette. */
export function renderMiniPortrait(
  cv: HTMLCanvasElement,
  face: FaceConfig,
  defeated: boolean,
  size = 48,
  locked = false,
): void {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  cv.width = size * dpr;
  cv.height = size * dpr;
  const ctx = cv.getContext('2d');
  if (!ctx) return;
  ctx.save();
  ctx.scale(dpr, dpr);
  ctx.translate(size / 2, size / 2 - 3);
  const s = (size / 48) * (locked ? 0.25 : 0.36); // smaller, so the outline reads
  ctx.scale(s, s);
  drawFace(ctx, face, {
    expr: defeated ? 'stunned' : 'taunt',
    t: 1.2,
    damage: defeated ? 0.45 : 0,
  });
  ctx.restore();
  if (locked) {
    ctx.globalCompositeOperation = 'source-atop';
    ctx.fillStyle = LOCKED_FILL;
    ctx.fillRect(0, 0, cv.width, cv.height);
  }
  ctx.globalCompositeOperation = 'destination-over';
  ctx.fillStyle = locked ? '#5a6585' : bodyTone(face.skin).dark;
  ctx.fillRect(0, 0, cv.width, cv.height);
}

/**
 * Full-body picture for the wardrobe: the same figure the 2D ring draws, in guard stance.
 * SWAP POINT for the 3D picture: once src/render3d/preview.ts exists, call
 * `drawLook3D(cv, look)` first and return if it says true. This is the only place that draws it.
 */
export function renderFullPreview(cv: HTMLCanvasElement, look: Look): void {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = 220;
  const h = 320;
  cv.width = w * dpr;
  cv.height = h * dpr;
  const ctx = cv.getContext('2d');
  if (!ctx) return;
  ctx.scale(dpr, dpr);
  ctx.translate(w / 2, 82);
  ctx.scale(0.5, 0.5);
  drawBoxer(ctx, look, NEUTRAL_POSE);
}
