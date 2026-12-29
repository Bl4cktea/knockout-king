import * as THREE from 'three';
import { mulberry32 } from '../util/math';

/** Pictures in the effects sheet, in a 3x3 grid. */
export const PIC = {
  burst: 0,
  ring: 1,
  star: 2,
  drop: 3,
  puff: 4,
  shield: 5,
  ghost: 6,
  streak: 7,
  glow: 8,
} as const;
export type Pic = (typeof PIC)[keyof typeof PIC];

const CELL = 256;
/** Red takes the effect's own colour, green stays white, black is the ink outline. */
const TINT = '#f00';
const WHITE = '#0f0';
const INK = '#000';

type Draw = (c: CanvasRenderingContext2D) => void;

const poly = (c: CanvasRenderingContext2D, pts: [number, number][]): void => {
  c.beginPath();
  for (const [x, y] of pts) c.lineTo(x, y);
  c.closePath();
};

const spikes = (n: number, r: (i: number) => number): [number, number][] =>
  Array.from({ length: n * 2 }, (_, i) => {
    const a = (i / (n * 2)) * Math.PI * 2 - Math.PI / 2;
    return [Math.cos(a) * r(i), Math.sin(a) * r(i)];
  });

const inked = (c: CanvasRenderingContext2D, fill: string, line: number): void => {
  c.lineJoin = 'round';
  c.strokeStyle = INK;
  c.lineWidth = line;
  c.stroke();
  c.fillStyle = fill;
  c.fill();
};

const DRAW: Record<Pic, Draw> = {
  [PIC.burst]: (c) => {
    const rnd = mulberry32(7);
    const jag = Array.from({ length: 13 }, () => 88 + rnd() * 30);
    const r = (k: number) => (i: number) => k * (i % 2 ? 58 : (jag[i / 2] ?? 100));
    poly(c, spikes(13, r(1)));
    inked(c, TINT, 11);
    poly(c, spikes(13, r(0.62)));
    c.fillStyle = WHITE;
    c.fill();
  },
  [PIC.ring]: (c) => {
    c.lineWidth = 13;
    c.strokeStyle = TINT;
    c.beginPath();
    c.arc(0, 0, 108, 0, 7);
    c.stroke();
    c.lineWidth = 5;
    c.strokeStyle = WHITE;
    c.beginPath();
    c.arc(0, 0, 106, 0, 7);
    c.stroke();
  },
  [PIC.star]: (c) => {
    poly(
      c,
      spikes(5, (i) => (i % 2 ? 50 : 106)),
    );
    inked(c, TINT, 18);
  },
  [PIC.drop]: (c) => {
    c.beginPath();
    c.moveTo(0, -104);
    c.bezierCurveTo(20, -40, 66, 0, 66, 44);
    c.arc(0, 44, 66, 0, Math.PI);
    c.bezierCurveTo(-66, 0, -20, -40, 0, -104);
    inked(c, TINT, 14);
    c.fillStyle = WHITE;
    c.beginPath();
    c.ellipse(-24, 46, 13, 26, 0.3, 0, 7);
    c.fill();
  },
  [PIC.puff]: (c) => {
    const blobs = [
      [-52, 18, 46],
      [50, 22, 48],
      [-20, -34, 52],
      [32, -28, 46],
      [0, 32, 56],
    ] as const;
    for (const [grow, style] of [
      [7, INK],
      [0, TINT],
    ] as const) {
      c.fillStyle = style;
      for (const [x, y, r] of blobs) {
        c.beginPath();
        c.arc(x, y, r + grow, 0, 7);
        c.fill();
      }
    }
    c.fillStyle = WHITE;
    c.beginPath();
    c.ellipse(-26, -46, 26, 16, -0.4, 0, 7);
    c.fill();
  },
  [PIC.shield]: (c) => {
    const edge = (k: number): void => {
      c.beginPath();
      c.moveTo(0, -108 * k);
      c.quadraticCurveTo(46 * k, -82 * k, 90 * k, -80 * k);
      c.quadraticCurveTo(98 * k, 50 * k, 0, 112 * k);
      c.quadraticCurveTo(-98 * k, 50 * k, -90 * k, -80 * k);
      c.quadraticCurveTo(-46 * k, -82 * k, 0, -108 * k);
      c.closePath();
    };
    edge(1);
    c.globalAlpha = 0.4;
    c.fillStyle = TINT;
    c.fill();
    c.globalAlpha = 1;
    c.lineWidth = 14;
    c.strokeStyle = TINT;
    edge(0.94);
    c.stroke();
    c.lineWidth = 7;
    c.strokeStyle = WHITE;
    edge(0.8);
    c.stroke();
  },
  [PIC.ghost]: (c) => {
    // A boxer from behind: head, shoulders, raised gloves, trunks and legs.
    c.fillStyle = c.strokeStyle = TINT;
    c.lineCap = c.lineJoin = 'round';
    const dot = (x: number, y: number, r: number): void => {
      c.beginPath();
      c.arc(x, y, r, 0, 7);
      c.fill();
    };
    dot(0, -74, 34);
    dot(-54, -30, 22);
    dot(54, -30, 22);
    poly(c, [
      [-46, -40],
      [46, -40],
      [34, 40],
      [-34, 40],
    ]);
    c.fill();
    c.lineWidth = 24;
    for (const s of [-1, 1]) {
      c.beginPath();
      c.moveTo(s * 20, 40);
      c.lineTo(s * 25, 98);
      c.stroke();
    }
  },
  [PIC.streak]: (c) => {
    poly(c, [
      [0, -118],
      [15, 0],
      [0, 118],
      [-15, 0],
    ]);
    c.fillStyle = TINT;
    c.fill();
    poly(c, [
      [0, -80],
      [6, 0],
      [0, 80],
      [-6, 0],
    ]);
    c.fillStyle = WHITE;
    c.fill();
  },
  [PIC.glow]: (c) => {
    const g = c.createRadialGradient(0, 0, 4, 0, 0, 118);
    g.addColorStop(0, 'rgba(255,0,0,1)');
    g.addColorStop(0.4, 'rgba(255,0,0,.45)');
    g.addColorStop(1, 'rgba(255,0,0,0)');
    c.fillStyle = g;
    c.fillRect(-118, -118, 236, 236);
  },
};

/** All effect pictures on one sheet, so every effect can share a single draw call. */
export function fxAtlas(): THREE.Texture {
  const cv = document.createElement('canvas');
  cv.width = cv.height = CELL * 3;
  const c = cv.getContext('2d');
  if (c) {
    for (const pic of Object.values(PIC)) {
      c.setTransform(1, 0, 0, 1, ((pic % 3) + 0.5) * CELL, (Math.floor(pic / 3) + 0.5) * CELL);
      DRAW[pic](c);
    }
  }
  // Left as plain numbers (no colour space): the channels are masks, not colours.
  return new THREE.CanvasTexture(cv);
}
