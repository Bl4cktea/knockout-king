import * as THREE from 'three';
import { mulberry32 } from '../../util/math';
import type { Quality } from '../quality';
import { squareSeats } from './crowd';
import type { Arena } from './index';
import { FLOOR, Kit, buildRoom, wallText } from './kit';
import { matBase } from './ring';
import { buildVenue } from './venue';

type Ctx = CanvasRenderingContext2D;
const ROOM = { half: 12.5, back: -11.5, front: 14, height: 10.5 };

/** Old brick over a painted lower half, with daylight in high windows. */
function gymWall(c: Ctx, w: number, h: number, windows: number[]): void {
  const rnd = mulberry32(w * 10);
  c.fillStyle = '#5e3a34';
  c.fillRect(0, 0, w, h);
  for (let y = 3.2, row = 0; y < h; y += 0.42, row++)
    for (let x = (row % 2) * -0.5; x < w; x += 1) {
      if (rnd() < 0.45) continue;
      c.fillStyle = ['#6b443b', '#553330', '#744a3e'][Math.floor(rnd() * 3)] as string;
      c.fillRect(x + 0.04, y + 0.04, 0.92, 0.34);
    }
  // chipped paint
  c.fillStyle = '#34504f';
  c.fillRect(0, 0, w, 3.1);
  for (let x = 0; x < w; x += 0.5) {
    c.beginPath();
    c.arc(x, 3.1, 0.12 + rnd() * 0.22, 0, 7);
    c.fill();
  }
  c.fillStyle = '#2a4241';
  c.fillRect(0, 0, w, 0.5);
  for (const x of windows) {
    const [y0, y1] = [5.7, 9.2];
    // light spilling down the wall under the window
    const spill = c.createLinearGradient(0, y0, 0, y0 - 2.6);
    spill.addColorStop(0, 'rgba(255,226,170,.30)');
    spill.addColorStop(1, 'rgba(255,226,170,0)');
    c.fillStyle = spill;
    c.fillRect(x - 2.2, y0 - 2.6, 4.4, 2.6);
    c.fillStyle = '#2b2422';
    c.fillRect(x - 2.15, y0 - 0.2, 4.3, y1 - y0 + 0.4);
    for (let i = 0; i < 4; i++)
      for (let j = 0; j < 3; j++) {
        // one broken pane is patched with cardboard
        c.fillStyle =
          rnd() < 0.08
            ? '#8a6a45'
            : (['#cfe6ee', '#bcdbe8', '#e6efe2'][Math.floor(rnd() * 3)] as string);
        c.fillRect(x - 2 + i * 1.02, y0 + j * 1.18, 0.93, 1.08);
      }
  }
}

function poster(
  c: Ctx,
  x: number,
  y: number,
  paper: string,
  ink: string,
  words: string[],
  turn: number,
): void {
  c.save();
  c.translate(x, y);
  c.rotate(turn);
  c.fillStyle = paper;
  c.fillRect(-0.85, -1.1, 1.7, 2.2);
  c.fillStyle = 'rgba(230,220,180,.55)'; // sticky tape
  c.fillRect(-0.25, 0.95, 0.5, 0.3);
  c.fillStyle = ink;
  c.beginPath();
  c.arc(0.05, 0.25, 0.42, 0, 7);
  c.arc(-0.38, 0.2, 0.17, 0, 7);
  c.fill();
  c.fillRect(-0.25, -0.35, 0.6, 0.3);
  words.forEach((t, i) => wallText(c, t, 0, -0.58 - i * 0.32, 0.34, ink));
  c.restore();
}

/** Like roundRect, which older phones don't have. */
function roundBox(c: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

function gymMat(c: Ctx, s: number): void {
  matBase(c, s, { mat: '#376d4e', line: '#e8dfc0', badge: '#2f5f43', radius: 235 });
  // tape patches and scuffs
  c.fillStyle = '#6f8f76';
  for (const [x, y, w, h, a] of [
    [250, 250, 150, 34, 0.4],
    [250, 250, 150, 34, -0.5],
    [800, 720, 170, 36, 0.2],
    [180, 800, 120, 30, -0.2],
  ] as const) {
    c.save();
    c.translate(x, y);
    c.rotate(a);
    c.fillRect(-w / 2, -h / 2, w, h);
    c.restore();
  }
  // a hand-painted glove
  c.save();
  c.translate(s / 2, s / 2);
  c.rotate(-0.18);
  c.fillStyle = '#e8dfc0';
  c.beginPath();
  roundBox(c, -95, -150, 200, 215, 90);
  roundBox(c, -150, -60, 100, 105, 48);
  c.fill();
  c.fillRect(-70, 80, 150, 62);
  c.strokeStyle = '#2f5f43';
  c.lineWidth = 12;
  c.beginPath();
  c.arc(-72, -8, 52, -1.2, 1.3);
  c.moveTo(-70, 104);
  c.lineTo(80, 104);
  c.stroke();
  c.restore();
}

function furniture(root: THREE.Group): (t: number, hype: number, move: number) => void {
  const top = FLOOR + ROOM.height;
  const kit = new Kit();
  // lockers along the left wall, one left open
  const metal = ['#3f6f78', '#4a7f86', '#7a4a3a', '#3f6f78', '#5d7a52'];
  for (let i = 0; i < 11; i++) {
    const z = -9.6 + i * 1.12;
    kit.box(metal[i % 5] as string, [1, 3.7, 1.05], [-11.9, FLOOR + 1.85, z]);
    for (const y of [2.9, 3.1, 3.3]) kit.box('#22333a', [0.04, 0.07, 0.55], [-11.38, FLOOR + y, z]);
    kit.box('#d8d0b0', [0.06, 0.24, 0.08], [-11.36, FLOOR + 1.9, z + 0.36]);
  }
  kit.box('#4a7f86', [1, 3.5, 0.08], [-10.9, FLOOR + 1.85, -3.4], [0, 0.3, 0]);
  // a duffel bag on top, a mop and bucket, a weight rack and a stack of mats
  kit.ball('#a8562f', 0.42, [-11.9, FLOOR + 4.05, 0.3], [0.9, 0.8, 1.7]);
  kit.bar('#8a6a45', 0.06, [10.9, FLOOR, -10.6], [11.6, FLOOR + 3.6, -11.2]);
  for (const y of [0.7, 1.7]) {
    kit.box('#2d3338', [0.9, 0.12, 5], [11.6, FLOOR + y, -4]);
    for (let i = 0; i < 5; i++)
      for (const dz of [-0.24, 0.24])
        kit.can(
          '#4a5158',
          0.27,
          0.27,
          0.2,
          [11.5, FLOOR + y + 0.32, -6 + i + dz],
          [Math.PI / 2, 0, 0],
        );
  }
  for (const z of [-6.4, -1.6]) kit.box('#2d3338', [0.9, 2, 0.12], [11.6, FLOOR + 1, z]);
  ['#7d3b34', '#345a7a', '#7d3b34'].forEach((c, i) =>
    kit.box(c, [2.4, 0.4, 3], [11, FLOOR + 0.2 + i * 0.41, 2.5 + (i % 2) * 0.12]),
  );
  // roof beams and tin lamps
  for (const z of [-9, -4, 1, 6, 11]) kit.box('#35271f', [25, 0.5, 0.4], [0, top - 0.3, z]);
  const lamps = new Kit();
  for (const [x, z] of [
    [-5, -4],
    [5, -4],
    [-5, 6],
    [5, 6],
  ] as const) {
    kit.bar('#1d1714', 0.03, [x, top, z], [x, top - 1.5, z]);
    kit.can('#3f6f5c', 0.15, 0.75, 0.5, [x, top - 1.7, z]);
    lamps.ball('#ffedb8', 0.3, [x, top - 1.95, z]);
  }
  kit.build(root);
  lamps.build(root, { glow: true });

  // heavy bags hang from the roof and swing a little
  const bags = [
    { x: -7.3, z: -9.7, color: '#7a2f28' },
    { x: 7.5, z: -9.9, color: '#5b4030' },
    { x: -9.7, z: 4.6, color: '#2f4560' },
  ].map(({ x, z, color }) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, top, z);
    new Kit()
      .bar('#8a8f94', 0.04, [0, 0, 0], [0, -4.4, 0])
      .bar('#8a8f94', 0.03, [0, -4.2, 0], [-0.5, -5, 0])
      .bar('#8a8f94', 0.03, [0, -4.2, 0], [0.5, -5, 0])
      .add(new THREE.CapsuleGeometry(0.68, 2.3, 4, 14), color, [0, -6.6, 0])
      .can('#a89c80', 0.7, 0.7, 0.45, [0, -6.7, 0])
      .can('#1f1a18', 0.7, 0.7, 0.1, [0, -5.6, 0])
      .build(pivot);
    root.add(pivot);
    return pivot;
  });
  return (t, hype, move) =>
    bags.forEach((b, i) => {
      b.rotation.z = Math.sin(t * 1.1 + i * 2) * (0.025 + hype * 0.05) * move;
      b.rotation.x = Math.sin(t * 0.9 + i) * 0.02 * move;
    });
}

/** Where it all starts: a scruffy neighbourhood gym on a sunny afternoon. */
export function buildGabby(q: Quality): Arena {
  const rows = q.crowdRows > 3 ? 2 : 1;
  const shaft = { color: '#ffe2a8', swing: 0, length: 13, width: 2.4 };
  return buildVenue(q, {
    lights: {
      sky: '#dfeaff',
      ground: '#5a4030',
      fill: 1.6,
      key: '#fff4e0',
      power: 2.5,
      rims: [['#ffe2b8', 1.1, -6, 6, -5]],
    },
    ring: {
      apron: '#75543a',
      trim: '#d8c89a',
      post: '#8a4a34',
      knob: '#e0cfa0',
      ropes: ['#8f3b34', '#d9cfb0', '#8f3b34'],
      mat: gymMat,
    },
    seats: squareSeats(rows, { r: 8.7, gap: 1.35, rise: 0, width: 1.55, fill: 0.72 }),
    crowd: {
      shirts: ['#a8563f', '#4a7f8a', '#b8964a', '#6a7f4a', '#8a8478', '#8a4a6a'],
      hair: ['#2a1c14', '#5a3a22', '#8a6a3a', '#777069', '#a8562f'],
      light: 0.6,
      size: 1.2,
      groove: 0.1,
      chairs: true,
      signs: ['GO!', 'JAB!', 'HI MUM', 'U GOT THIS'],
      signColors: ['#b8a678', '#4a2a20'],
    },
    beams: [
      { ...shaft, at: [-12, 8.2, -6.5], tilt: [0.62, 0], power: 0.5 },
      { ...shaft, at: [-12, 8.2, -0.5], tilt: [0.62, 0], power: 0.5 },
      { ...shaft, at: [-12, 8.2, 5.5], tilt: [0.62, 0], power: 0.5 },
      { ...shaft, at: [8.6, 7.6, -11.2], tilt: [0.1, 0.35], power: 0.4 },
    ],
    sprays: [
      {
        count: 70,
        from: [[-6, 3, -3]],
        spread: [6, 3.5, 6],
        velocity: [0.1, -0.05, 0.05],
        scatter: 0.12,
        gravity: 0,
        drag: 0,
        life: 9,
        size: 0.09,
        colors: ['#ffe9bd'],
        alpha: 0.55,
        look: 'spark',
      },
    ],
    build(root) {
      buildRoom(root, {
        ...ROOM,
        backWall(c, w, h) {
          gymWall(c, w, h, [3.6, w - 3.6]);
          // the club's bedsheet banner, kept dull because the rival's head is in front of it
          c.fillStyle = '#8d8064';
          c.fillRect(7.6, 6, 9.8, 1.9);
          wallText(c, 'THE SWEAT BOX', w / 2, 6.95, 1.15, '#5a2a24', -0.015);
          poster(c, 7.1, 4.5, '#a8926a', '#6b2a24', ['FIGHT', 'NIGHT'], 0.06);
          poster(c, w - 7.1, 4.4, '#7f8f86', '#28404a', ['NO', 'PAIN'], -0.08);
        },
        sideWall(c, w, h) {
          gymWall(c, w, h, [5, 11, 17, 23]);
          poster(c, 8, 4.6, '#b8a070', '#6b2a24', ['BIG', 'BOUT'], 0.05);
          poster(c, 14, 4.5, '#8a9a90', '#28404a', ['EAT', 'SOUP'], -0.06);
          poster(c, 20, 4.6, '#b08a5a', '#3a2a50', ['KEEP', 'BOPPING'], 0.04);
        },
        floor(c, s) {
          const rnd = mulberry32(2);
          for (let i = 0; i < 8; i++) {
            c.fillStyle = ['#6b4c34', '#624530', '#73533a'][i % 3] as string;
            c.fillRect(0, (i * s) / 8, s, s / 8 - 4);
            c.fillStyle = '#3f2c20';
            c.fillRect(0, ((i + 1) * s) / 8 - 4, s, 4);
            c.fillRect(rnd() * s, (i * s) / 8, 4, s / 8);
          }
        },
        tiles: 4,
        ceiling: '#2c211b',
      });
      return [furniture(root)];
    },
  });
}
