import { FONT, TAU } from '../config';
import type { Expr, FaceConfig } from '../face/config';
import { drawFace } from '../face/draw';
import { bodyTone } from '../face/palette';
import { G } from '../sim/state';

export type Ctx = CanvasRenderingContext2D;

/** Colours match the page tokens in style.css. */
export const INK = 'rgba(7,8,13,.84)';
export const RED = '#d62839';
export const BLUE = '#2f7fb8';
export const GOLD = '#ffd23f';
export const GREEN = '#7dff9b';
export const WHITE = '#ffffff';
export const SOFT = '#d5daea';

const SANS = '"Space Grotesk",system-ui,sans-serif';

/** A leaning panel: `l` and `r` are how far the bottom corners lean in from the left and right. */
export function slab(
  ctx: Ctx,
  x: number,
  y: number,
  w: number,
  h: number,
  l: number,
  r: number,
  fill: string,
): void {
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + w, y);
  ctx.lineTo(x + w - r, y + h);
  ctx.lineTo(x + l, y + h);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

/** Small readable text. Shrinks to `max` wide rather than spilling over. */
export function label(
  ctx: Ctx,
  s: string,
  x: number,
  y: number,
  size: number,
  color: string,
  align: CanvasTextAlign,
  max?: number,
  outline = false,
): void {
  ctx.font = `500 ${size}px ${SANS}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  if (outline) {
    ctx.lineJoin = 'round';
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#000';
    ctx.strokeText(s, x, y, max);
  }
  ctx.fillStyle = color;
  ctx.fillText(s, x, y, max);
}

/** Largest size, up to `size`, at which `s` fits in `max`. The pixel font is one em per letter. */
export const fitSize = (s: string, size: number, max: number): number =>
  Math.min(size, max / Math.max(1, s.length));

/** Leaning headline in the pixel font with a coloured drop edge. */
export function headline(
  ctx: Ctx,
  s: string,
  x: number,
  y: number,
  size: number,
  color: string,
  align: CanvasTextAlign = 'center',
  edge = '#000',
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.transform(1, 0, -0.14, 1, 0, 0);
  ctx.font = `${size}px ${FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(4, size / 4.5);
  ctx.strokeStyle = '#000';
  const d = size * 0.1;
  ctx.strokeText(s, 0, d);
  ctx.strokeText(s, 0, 0);
  ctx.fillStyle = edge;
  ctx.fillText(s, 0, d);
  ctx.fillStyle = color;
  ctx.fillText(s, 0, 0);
  ctx.restore();
}

/** Split text into lines no wider than `max` at the current label size. */
export function wrap(ctx: Ctx, s: string, size: number, max: number): string[] {
  ctx.font = `500 ${size}px ${SANS}`;
  const lines: string[] = [];
  let line = '';
  for (const word of s.split(' ')) {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > max) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

interface Shot {
  canvas: HTMLCanvasElement;
  key: string;
}
/** The last drawn picture of each face. Only two are ever on screen together. */
const shots = new WeakMap<FaceConfig, Shot>();
/** How often a portrait is redrawn, per second. At this size nothing finer can be seen. */
const PORTRAIT_RATE = 12;

/** The face of a portrait on its coloured disc, `d` pixels across, redrawn only when it changes. */
function mugshot(face: FaceConfig, expr: Expr, d: number, damage: number): HTMLCanvasElement {
  let shot = shots.get(face);
  if (!shot) shots.set(face, (shot = { canvas: document.createElement('canvas'), key: '' }));
  const key = `${expr}|${d}|${Math.floor(G.time * PORTRAIT_RATE)}|${damage.toFixed(2)}`;
  const { canvas } = shot;
  if (shot.key === key) return canvas;
  shot.key = key;
  if (canvas.width !== d) canvas.width = canvas.height = d;
  const c = canvas.getContext('2d');
  if (!c) return canvas;
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.clearRect(0, 0, d, d);
  c.save();
  c.beginPath();
  c.arc(d / 2, d / 2, d / 2, 0, TAU);
  c.fillStyle = bodyTone(face.skin).dark;
  c.fill();
  c.clip();
  const s = d / 120;
  c.setTransform(s, 0, 0, s, d / 2, d / 2 - 8 * s);
  drawFace(c, face, { expr, t: G.time, damage });
  c.restore();
  return canvas;
}

export function portrait(
  ctx: Ctx,
  face: FaceConfig,
  expr: Expr,
  x: number,
  y: number,
  r: number,
  ring: string,
  hurt = 0,
  damage = 0,
): void {
  const circle = (): void => {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
  };
  const px = Math.max(8, Math.round(2 * r * ctx.getTransform().a));
  ctx.drawImage(mugshot(face, expr, px, damage), x - r, y - r, r * 2, r * 2);
  circle();
  if (hurt > 0) {
    ctx.fillStyle = `rgba(255,40,40,${Math.min(0.5, hurt)})`;
    ctx.fill();
  }
  ctx.lineWidth = r * 0.2;
  ctx.strokeStyle = '#000';
  ctx.stroke();
  ctx.lineWidth = r * 0.11;
  ctx.strokeStyle = ring;
  ctx.stroke();
}

export function heart(ctx: Ctx, x: number, y: number, s: number, color: string): void {
  ctx.beginPath();
  ctx.moveTo(x, y + s * 0.8);
  ctx.bezierCurveTo(x - s * 1.7, y - s * 0.3, x - s * 0.7, y - s * 1.3, x, y - s * 0.35);
  ctx.bezierCurveTo(x + s * 0.7, y - s * 1.3, x + s * 1.7, y - s * 0.3, x, y + s * 0.8);
  ctx.fillStyle = color;
  ctx.fill();
}
