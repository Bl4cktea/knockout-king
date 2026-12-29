import * as THREE from 'three';
import { mulberry32 } from '../../util/math';
import { RING_Z as CZ } from '../layout';
import type { Quality } from '../quality';
import { squareSeats } from './crowd';
import type { Arena } from './index';
import { FLOOR, Kit, buildRoom, wallText } from './kit';
import { matBase } from './ring';
import { buildVenue } from './venue';
import type { SetPiece } from './venue';

type Ctx = CanvasRenderingContext2D;
const ROOM = { half: 15, back: -13, front: 16, height: 14 };
const STEEL = '#46525c';
const DARK = '#2a333b';
const RUST = '#6e4532';
const YELLOW = '#d9a520';
/** Big wall fans: [side of the hall, along the wall, height]. */
const FANS = [
  ['back', -8.7, 3.9],
  ['back', 8.7, 3.9],
  ['left', -6, 5.4],
  ['right', 9, 5.4],
] as const;

function stripes(c: Ctx, x: number, y: number, w: number, h: number): void {
  c.save();
  c.beginPath();
  c.rect(x, y, w, h);
  c.clip();
  c.fillStyle = '#1c2024';
  c.fillRect(x, y, w, h);
  c.fillStyle = YELLOW;
  for (let k = x - h; k < x + w; k += h * 2) {
    c.beginPath();
    c.moveTo(k, y);
    c.lineTo(k + h, y);
    c.lineTo(k + h * 2, y + h);
    c.lineTo(k + h, y + h);
    c.fill();
  }
  c.restore();
}

function steelWall(c: Ctx, w: number, h: number, fans: number[]): void {
  const rnd = mulberry32(w * 7);
  c.fillStyle = '#28323a';
  c.fillRect(0, 0, w, h);
  for (let x = 0; x < w; x += 0.5) {
    c.fillStyle = '#313d46';
    c.fillRect(x, 0, 0.26, h);
  }
  // rust running down from the seams
  for (let i = 0; i < 26; i++) {
    const [x, y, len] = [rnd() * w, 3 + rnd() * (h - 4), 0.8 + rnd() * 2];
    const g = c.createLinearGradient(0, y, 0, y - len);
    g.addColorStop(0, 'rgba(120,66,40,.55)');
    g.addColorStop(1, 'rgba(120,66,40,0)');
    c.fillStyle = g;
    c.fillRect(x, y - len, 0.25 + rnd() * 0.5, len);
  }
  c.fillStyle = '#1d252b';
  c.fillRect(0, 4.4, w, 0.14);
  c.fillRect(0, 8.7, w, 0.2);
  // a strip of dirty skylight high up
  for (let x = 0.4; x < w - 1; x += 2.1) {
    c.fillStyle = rnd() < 0.2 ? '#3d5560' : '#8fb2c0';
    c.fillRect(x, 9.4, 1.8, 2.4);
    c.fillStyle = '#28323a';
    c.fillRect(x + 0.85, 9.4, 0.1, 2.4);
  }
  stripes(c, 0, 2.9, w, 0.42);
  // glow behind the fans
  for (const [x, y] of fans.map((f, i) => [f, i < 2 && fans.length > 1 ? 5.4 : 6.9] as const)) {
    c.fillStyle = '#151b20';
    c.beginPath();
    c.arc(x, y, 2.05, 0, 7);
    c.fill();
    const g = c.createRadialGradient(x, y, 0.2, x, y, 1.8);
    g.addColorStop(0, '#9fc4d2');
    g.addColorStop(1, '#4f7484');
    c.fillStyle = g;
    c.beginPath();
    c.arc(x, y, 1.8, 0, 7);
    c.fill();
  }
}

function steelMat(c: Ctx, s: number): void {
  matBase(c, s, { mat: '#4b5862', line: '#1c2024', badge: '#3a454e' });
  for (let i = 0; i < 4; i++) {
    c.save();
    c.translate(s / 2, s / 2);
    c.rotate((i * Math.PI) / 2);
    c.translate(-s / 2, -s / 2);
    stripes(c, 58, 58, s - 116, 34);
    // rivets
    c.fillStyle = '#6b7a85';
    for (let x = 130; x < s - 100; x += 109) {
      c.beginPath();
      c.arc(x, 122, 9, 0, 7);
      c.fill();
    }
    c.restore();
  }
  // a gear with a dumb-bell through it
  c.save();
  c.translate(s / 2, s / 2);
  c.fillStyle = '#94a1aa';
  for (let i = 0; i < 10; i++) {
    c.rotate(Math.PI / 5);
    c.fillRect(-28, -205, 56, 60);
  }
  c.beginPath();
  c.arc(0, 0, 165, 0, 7);
  c.fill();
  c.fillStyle = '#3a454e';
  c.beginPath();
  c.arc(0, 0, 118, 0, 7);
  c.fill();
  c.rotate(-0.5);
  c.fillStyle = YELLOW;
  c.fillRect(-90, -13, 180, 26);
  for (const k of [-1, 1]) {
    c.fillRect(k * 72 - 17, -58, 34, 116);
    c.fillRect(k * 100 - 10, -38, 20, 76);
  }
  c.restore();
}

function structure(root: THREE.Group): void {
  const kit = new Kit();
  const top = FLOOR + ROOM.height;
  const beam = (x: number, z: number, turn: number): void => {
    // an I-beam column
    const [a, b] = turn ? [0.16, 0.7] : [0.7, 0.16];
    kit.box(STEEL, [a, ROOM.height, b], [x - (turn ? 0.26 : 0), FLOOR + 7, z - (turn ? 0 : 0.26)]);
    kit.box(STEEL, [a, ROOM.height, b], [x + (turn ? 0.26 : 0), FLOOR + 7, z + (turn ? 0 : 0.26)]);
    kit.box(DARK, [turn ? 0.5 : 0.16, ROOM.height, turn ? 0.16 : 0.5], [x, FLOOR + 7, z]);
  };
  for (const x of [-12.2, -5.4, 5.4, 12.2]) beam(x, -12.4, 0);
  for (const z of [-9.5, -2.5, 4.5, 11.5]) for (const s of [-1, 1]) beam(s * 14.4, z, 1);
  // roof trusses
  for (const z of [-8, -1, 6]) {
    for (const y of [8.4, 9.8]) kit.box(RUST, [30, 0.24, 0.3], [0, y, z]);
    for (let x = -15, i = 0; x < 15; x += 2, i++)
      kit.bar(RUST, 0.08, [x, i % 2 ? 9.8 : 8.4, z], [x + 2, i % 2 ? 8.4 : 9.8, z], 4);
  }
  // fan hoods
  for (const [wall, k, y] of FANS)
    kit.add(
      new THREE.TorusGeometry(1.95, 0.16, 8, 28),
      YELLOW,
      wall === 'back' ? [k, y, -12.85] : [wall === 'left' ? -14.85 : 14.85, y, k],
      [0, wall === 'back' ? 0 : Math.PI / 2, 0],
    );
  // barriers round the ring keep this lot back
  const r = 8;
  for (let side = 0; side < 4; side++) {
    const turn = (side * Math.PI) / 2;
    const put = (color: string, size: [number, number, number], u: number, y: number): void => {
      const x = Math.cos(turn) * u + Math.sin(turn) * -r;
      const z = -Math.sin(turn) * u + Math.cos(turn) * -r;
      kit.box(color, size, [x, FLOOR + y, CZ + z], [0, turn, 0]);
    };
    for (const y of [0.45, 1.75]) put('#7d8b95', [r * 2 + 0.1, 0.11, 0.11], 0, y);
    for (let i = 0; i <= 8; i++) put('#7d8b95', [0.13, 1.9, 0.13], -r + i * 2, 0.95);
    for (let i = 0; i < 8; i++)
      put(i % 2 ? '#39444d' : '#8a6a1c', [1.7, 0.8, 0.05], -r + 1 + i * 2, 1.1);
  }
  // pipes, oil drums and the crane rail
  for (const y of [6.9, 7.3]) kit.bar(RUST, 0.14, [-15, y, -12.6], [15, y, -12.6], 8);
  for (const [x, z, c] of [
    [-13.3, -11, '#7a3428'],
    [-12.2, -11.6, '#2f5560'],
    [13.2, -11.2, '#7a3428'],
    [-13.6, 8.5, '#8a6a1c'],
  ] as const) {
    kit.can(c, 0.62, 0.62, 1.7, [x, FLOOR + 0.85, z]);
    for (const y of [0.55, 1.15]) kit.can(DARK, 0.65, 0.65, 0.08, [x, FLOOR + y, z]);
  }
  kit.box(YELLOW, [30, 0.3, 0.5], [0, top - 1.2, -9.4]);
  kit.build(root);

  // furnace doors glowing in the side walls
  const fire = new Kit();
  for (const s of [-1, 1]) {
    fire.box('#ff7a1f', [0.1, 1.9, 2], [s * 14.9, FLOOR + 1.4, 1]);
    fire.box('#ffd35a', [0.12, 0.9, 1.4], [s * 14.88, FLOOR + 1.1, 1]);
  }
  fire.build(root, { glow: true });
}

function fans(root: THREE.Group): SetPiece {
  const spin = FANS.map(([wall, k, y]) => {
    const kit = new Kit().can(DARK, 0.42, 0.42, 0.3, [0, 0, 0], [Math.PI / 2, 0, 0]);
    for (let i = 0; i < 5; i++) {
      const a = (i * Math.PI * 2) / 5;
      kit.box(
        '#1c242a',
        [0.78, 1.5, 0.06],
        [-Math.sin(a) * 1.05, Math.cos(a) * 1.05, 0],
        [0.35, 0, a],
      );
    }
    const holder = new THREE.Group();
    if (wall === 'back') holder.position.set(k, y, -12.75);
    else {
      holder.position.set(wall === 'left' ? -14.75 : 14.75, y, k);
      holder.rotation.y = Math.PI / 2;
    }
    root.add(holder);
    return kit.build(holder, { outline: false });
  });
  return (t, _hype, move) => {
    if (move) spin.forEach((f, i) => (f.rotation.z = t * (i % 2 ? -1.1 : 1.3)));
  };
}

/** Chains from the crane, one with a hook and one holding up an iron ball. */
function chains(root: THREE.Group): SetPiece {
  const top = FLOOR + ROOM.height - 1.3;
  const link = (kit: Kit, len: number): void => {
    for (let y = 0, i = 0; y > -len; y -= 0.36, i++)
      kit.add(
        new THREE.TorusGeometry(0.17, 0.055, 5, 8),
        '#7d8b95',
        [0, y, 0],
        [0, i % 2 ? Math.PI / 2 : 0, 0],
        [0.8, 1.35, 1],
      );
  };
  const hang = (x: number, z: number, kit: Kit): THREE.Group => {
    const g = new THREE.Group();
    g.position.set(x, top, z);
    kit.build(g);
    root.add(g);
    return g;
  };
  const ball = new Kit();
  link(ball, 6);
  ball.ball('#38434c', 1.05, [0, -7, 0]).can(STEEL, 0.3, 0.4, 0.3, [0, -6, 0]);
  const hook = new Kit();
  link(hook, 5.4);
  hook
    .box(YELLOW, [0.7, 0.6, 0.4], [0, -5.7, 0])
    .add(new THREE.TorusGeometry(0.42, 0.13, 8, 16, 4.4), STEEL, [0, -6.5, 0], [0, 0, -2.6]);
  const loose = new Kit();
  link(loose, 7);
  const all = [hang(-5.6, -9.4, ball), hang(5.8, -9.4, hook), hang(-9.8, -4, loose)];
  return (t, hype, move) =>
    all.forEach(
      (g, i) => (g.rotation.z = Math.sin(t * 0.8 + i * 2.2) * (0.03 + hype * 0.03) * move),
    );
}

/** A cold steelworks after hours, full of people you'd rather not annoy. */
export function buildIvan(q: Quality): Arena {
  const cold = { color: '#a9d3e6', swing: 0.03, length: 13, width: 2.2, power: 0.4 };
  return buildVenue(q, {
    lights: {
      sky: '#cfe2f0',
      ground: '#3a3634',
      fill: 1.25,
      key: '#f6f6f2',
      power: 2.25,
      rims: [
        ['#9fd4ff', 1.8, -5, 6, -6],
        ['#ff8a3a', 1.1, 7, 1.5, -3],
      ],
    },
    ring: {
      apron: '#333d45',
      trim: YELLOW,
      post: '#6b7883',
      knob: YELLOW,
      ropes: ['#8a949c', '#c4ccd1', '#8a949c'],
      mat: steelMat,
    },
    seats: squareSeats(Math.max(2, q.crowdRows - 3), {
      r: 9,
      gap: 1.25,
      rise: 0.42,
      width: 1.3,
      fill: 0.93,
    }),
    crowd: {
      shirts: ['#4a5560', '#5a4a40', '#3f4a3a', '#6a4038', '#38424e', '#5f5a50'],
      hair: ['#1c1c1e', '#39424a', '#7a3a2a', '#2a2420', '#8a7a4a'],
      light: 0.56,
      size: 1.22,
      groove: 0.05,
      signs: ['CRUSH', 'STEEL!', 'OOF', 'NO MERCY'],
      signColors: ['#7f8a90', '#20262b'],
    },
    beams: [
      { ...cold, at: [-9, 8.2, -8], tilt: [-0.12, -0.1] },
      { ...cold, at: [9, 8.2, -8], tilt: [0.12, -0.1] },
      { ...cold, at: [-9, 8.2, -1], tilt: [-0.1, 0] },
      { ...cold, at: [-9, 8.2, 6], tilt: [-0.1, 0] },
    ],
    sprays: [
      {
        moving: true,
        count: 130, // welders at work up on the girders
        from: [
          [-11.8, 5.6, -11.6],
          [11.8, 5.2, -11.6],
          [-13.8, 5.8, 4.5],
        ],
        spread: [0.1, 0.1, 0.1],
        velocity: [0, 1, 1],
        scatter: 1.8,
        gravity: 7,
        drag: 0.4,
        life: 1.3,
        size: 0.24,
        colors: ['#ffd27a', '#ff9a3a', '#fff0c0'],
        alpha: 1,
        look: 'spark',
      },
      {
        count: 24,
        from: [
          [-12.5, FLOOR, -9],
          [12.5, FLOOR, -8],
          [-13, FLOOR, 6],
        ],
        spread: [0.3, 0, 0.3],
        velocity: [0.1, 1.1, 0],
        scatter: 0.2,
        gravity: 0,
        drag: 0.1,
        life: 5,
        size: 1.8,
        colors: ['#8fa0aa'],
        alpha: 0.2,
        look: 'puff',
      },
    ],
    build(root) {
      buildRoom(root, {
        ...ROOM,
        backWall(c, w, h) {
          steelWall(c, w, h, [w / 2 - 8.7, w / 2 + 8.7]);
          wallText(c, 'HALL 9', w / 2, 6.1, 1.5, '#4d5a64');
        },
        sideWall(c, w, h) {
          steelWall(c, w, h, [22]);
          wallText(c, 'MIND YOUR HEAD', w * 0.5, 5.7, 0.8, '#6b5a2a');
        },
        floor(c, s) {
          const rnd = mulberry32(4);
          c.fillStyle = '#2b3238';
          c.fillRect(0, 0, s, s);
          for (let i = 0; i < 30; i++) {
            c.fillStyle = i % 2 ? 'rgba(20,24,28,.35)' : 'rgba(70,80,88,.25)';
            c.beginPath();
            c.arc(rnd() * s, rnd() * s, 10 + rnd() * 60, 0, 7);
            c.fill();
          }
          c.strokeStyle = '#1f252a';
          c.lineWidth = 6;
          c.strokeRect(0, 0, s, s);
        },
        tiles: 4,
        ceiling: '#171d22',
      });
      structure(root);
      return [fans(root), chains(root)];
    },
  });
}
