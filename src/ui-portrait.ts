import type { FaceConfig } from './face/config';
import { drawFace } from './face/draw';
import { bodyTone } from './face/palette';
import type { Look } from './fighters/types';
import { NEUTRAL_POSE, drawBoxer } from './render/opponent';
import { savedView } from './view-mode';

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
  // The large picture on the challenge card is a square with room for any hair.
  const big = size > 64;
  ctx.translate(size / 2, size / 2 + (big ? size * 0.08 : -3));
  const s = (size / 48) * (locked ? 0.25 : big ? 0.27 : 0.36); // smaller, so the outline reads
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

type Draw3D = typeof import('./render3d/preview').drawLook3D;
let draw3D: Draw3D | null = null;
let asked = false;
/** What the wardrobe shows now, redrawn once the 3D code has arrived. */
let latest: (() => void) | null = null;
/** What the canvas holds, so an unchanged picture isn't drawn again as a bout starts or ends. */
let drawn = '';

/** Fetch the 3D drawing code after the page is up, unless the player chose the flat view. */
function want3D(): void {
  const view = new URLSearchParams(location.search).get('view') ?? savedView();
  if (asked || view === '2d') return;
  asked = true;
  import('./render3d/preview').then(
    (m) => {
      draw3D = m.drawLook3D;
      drawn = '';
      latest?.();
    },
    () => undefined, // the flat picture stays
  );
}

/** Full-body wardrobe picture, in 3D when possible. `build` is a fighter id or 'player'. */
export function renderFullPreview(cv: HTMLCanvasElement, look: Look, build: string): void {
  latest = () => renderFullPreview(cv, look, build);
  want3D();
  const key = build + JSON.stringify(look);
  if (key === drawn) return;
  drawn = key;
  try {
    if (draw3D?.(cv, look, build)) return;
  } catch {
    draw3D = null;
  }
  drawFlat(cv, look);
}

/** The same figure the 2D ring draws, in guard stance. */
function drawFlat(cv: HTMLCanvasElement, look: Look): void {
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
