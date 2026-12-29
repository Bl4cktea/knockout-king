import { clamp } from '../util/math';

/**
 * How much room the 3D view's HUD has, in CSS pixels. The three insets say how far on-screen
 * buttons reach in from an edge, so nothing that matters is drawn underneath them.
 */
export interface Box {
  w: number;
  h: number;
  /** Reach of a button in the top right corner. */
  tr: number;
  /** Reach of the controls in the bottom left and bottom right corners. */
  bl: number;
  br: number;
}

/** The HUD's own units: 12 units is always at least 11 CSS px on a phone, larger on big screens. */
export interface Layout {
  /** CSS px per unit. */
  k: number;
  w: number;
  h: number;
  /** Left edge and width of the scoreboard, clear of a button in the top right corner. */
  hudX: number;
  hudW: number;
  /** Room kept free on the right at the top, and on both sides at the bottom. */
  top: number;
  side: number;
}

/** Height of the scoreboard, in HUD units. */
export const HUD_H = 64;
const HUD_MAX = 620;

export function layoutFor(b: Box): Layout {
  // Never wider than the scoreboard needs, even in a very narrow window.
  const k = Math.min(clamp(Math.min(b.w / 390, b.h / 420), 0.92, 1.6), b.w / 330);
  const w = b.w / k;
  const top = b.tr / k;
  const hudW = Math.min(HUD_MAX, w - 2 * top);
  const side = Math.max(b.bl, b.br) / k;
  return { k, w, h: b.h / k, hudX: (w - hudW) / 2, hudW, top, side };
}

export const screenBox: Box = { w: 0, h: 0, tr: 0, bl: 0, br: 0 };

type Rect = Pick<DOMRect, 'left' | 'right' | 'top' | 'bottom' | 'width' | 'height'>;

/** Work out the insets from where the canvas and the buttons over it are on the page. */
export function boxFrom(c: Rect, buttons: readonly Rect[], gap = 8): Box {
  const box: Box = { w: c.width, h: c.height, tr: 0, bl: 0, br: 0 };
  for (const b of buttons) {
    const over =
      b.width > 0 &&
      b.left < c.right &&
      b.right > c.left &&
      b.top < c.bottom - 1 &&
      b.bottom > c.top + 1;
    if (!over) continue;
    const onLeft = (b.left + b.right) / 2 < (c.left + c.right) / 2;
    if (onLeft) box.bl = Math.max(box.bl, b.right - c.left + gap);
    else {
      const reach = c.right - b.left + gap;
      const y = (b.top + b.bottom) / 2 - c.top;
      if (y > c.height / 2) box.br = Math.max(box.br, reach);
      // Below the scoreboard it is in nobody's way.
      else if (b.top - c.top < HUD_H * 0.92) box.tr = Math.max(box.tr, reach);
    }
  }
  return box;
}

/** Measure the page. Called when the canvas changes size, never per frame. */
export function measureScreen(canvas: HTMLElement, buttons: Iterable<Element>): Box {
  const rects = [...buttons].map((b) => b.getBoundingClientRect());
  return Object.assign(screenBox, boxFrom(canvas.getBoundingClientRect(), rects));
}
