import * as THREE from 'three';
import { mulberry32 } from '../../util/math';
import type { Quality } from '../quality';
import { canvasTexture } from '../toon';
import { squareSeats } from './crowd';
import type { Arena } from './index';
import { FLOOR, Kit, buildRoom, picture } from './kit';
import { matBase } from './ring';
import { buildVenue } from './venue';
import type { SetPiece } from './venue';

type Ctx = CanvasRenderingContext2D;
type XY = [number, number];

const PINK = '#ff2fa8';
const CYAN = '#21d8ff';
const LIME = '#9dff4a';
const AMBER = '#ffa62b';
const ROOM = { half: 14, back: -13, front: 15, height: 12.5 };

const BOLT: XY[] = [
  [0.25, 1],
  [-0.6, -0.1],
  [-0.05, -0.1],
  [-0.25, -1],
  [0.6, 0.2],
  [0.05, 0.2],
];
const STAR: XY[] = Array.from({ length: 10 }, (_, i) => {
  const a = (i * Math.PI) / 5 + Math.PI / 2;
  const r = i % 2 ? 0.42 : 1;
  return [Math.cos(a) * r, Math.sin(a) * r];
});
const ring = (n: number, from = 0, to = Math.PI * 2): XY[] =>
  Array.from({ length: n }, (_, i) => {
    const a = from + ((to - from) * i) / n;
    return [Math.cos(a), Math.sin(a)];
  });

/** A shiny dance floor: faint tiles, streaks of reflected neon and a lightning badge. */
function danceMat(c: Ctx, s: number): void {
  matBase(c, s, { mat: '#231247', line: PINK, badge: '#1b0d38' });
  const n = 10;
  const w = (s - 116) / n;
  for (let i = 0; i < n * n; i++) {
    const [x, y] = [i % n, Math.floor(i / n)];
    c.fillStyle = (x + y) % 2 ? 'rgba(140,90,255,.16)' : 'rgba(0,0,0,.18)';
    c.fillRect(58 + x * w + 3, 58 + y * w + 3, w - 6, w - 6);
  }
  for (const [x, color] of [
    [170, '255,47,168'],
    [330, '33,216,255'],
    [710, '255,47,168'],
    [870, '33,216,255'],
  ] as const) {
    const g = c.createLinearGradient(0, 60, 0, 760);
    g.addColorStop(0, `rgba(${color},.34)`);
    g.addColorStop(1, `rgba(${color},0)`);
    c.fillStyle = g;
    c.fillRect(x - 34, 60, 68, 700);
  }
  c.lineWidth = 14;
  c.strokeStyle = CYAN;
  c.beginPath();
  c.arc(s / 2, s / 2, 222, 0, 7);
  c.fillStyle = '#1b0d38';
  c.fill();
  c.stroke();
  c.beginPath();
  for (const [x, y] of BOLT) c.lineTo(s / 2 + x * 170, s / 2 - y * 170);
  c.closePath();
  c.fillStyle = '#ffd23f';
  c.fill();
}

function clubWall(c: Ctx, w: number, h: number): void {
  const g = c.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#1a0c34');
  g.addColorStop(0.45, '#1f0f42');
  g.addColorStop(1, '#0a0618');
  c.fillStyle = g;
  c.fillRect(0, 0, w, h);
  // padded wall panels
  c.lineWidth = 0.06;
  c.strokeStyle = '#2d1858';
  c.beginPath();
  for (let x = -h; x < w + h; x += 1.6) {
    c.moveTo(x, 0);
    c.lineTo(x + h, h);
    c.moveTo(x, h);
    c.lineTo(x + h, 0);
  }
  c.stroke();
  // pools of neon light on the wall, kept to the outer thirds
  for (const [x, y, r, color] of [
    [w * 0.17, 5.4, 4.6, '255,47,168'],
    [w * 0.83, 5.4, 4.6, '33,216,255'],
    [w * 0.5, 9.6, 4.2, '150,70,255'],
  ] as const) {
    const p = c.createRadialGradient(x, y, 0.2, x, y, r);
    p.addColorStop(0, `rgba(${color},.5)`);
    p.addColorStop(1, `rgba(${color},0)`);
    c.fillStyle = p;
    c.fillRect(x - r, y - r, r * 2, r * 2);
  }
}

/** All neon tubes: outlines placed on the back wall or a side wall. */
function neon(root: THREE.Group): void {
  const glow = new Kit();
  const back = (
    color: string,
    pts: XY[],
    x: number,
    y: number,
    size: number,
    open = false,
  ): void => {
    const z = ROOM.back + 0.25;
    glow.path(
      color,
      0.075,
      pts.map(([a, b]) => [x + a * size, y + b * size, z] as const),
      !open,
    );
  };
  const side = (s: number, color: string, pts: XY[], z: number, y: number, size: number): void => {
    const x = s * (ROOM.half - 0.25);
    glow.path(
      color,
      0.085,
      pts.map(([a, b]) => [x, y + b * size, z - s * a * size] as const),
      true,
    );
  };
  // back wall: star and bolt either side, a striped sunset over the rival's head
  back(PINK, STAR, -8.6, 3.5, 1.55);
  back(PINK, STAR, -8.6, 3.5, 1.05);
  back(CYAN, BOLT, 8.6, 3.5, 1.75);
  back(CYAN, ring(20), 8.6, 3.5, 2.15);
  back(AMBER, ring(16, 0, Math.PI).concat([[-1, 0]]), 0, 6.4, 2.6);
  [0.2, 0.4, 0.62].forEach((y, i) => {
    const x = Math.sqrt(1 - y * y);
    back(
      i ? AMBER : PINK,
      [
        [-x, y],
        [x, y],
      ],
      0,
      6.4,
      2.6,
      true,
    );
  });
  for (const s of [-1, 1]) {
    const zig: XY[] = Array.from({ length: 6 }, (_, i) => [s * (3.6 + i * 1.3), i % 2 ? 0.55 : 0]);
    back(s < 0 ? CYAN : PINK, zig, 0, 6.3, 1, true);
  }
  // side walls: arcade shapes
  for (const s of [-1, 1]) {
    side(s, CYAN, ring(3, Math.PI / 2, Math.PI * 2.5), -7.5, 4.6, 1.9);
    side(s, PINK, ring(18), -2, 4.8, 1.6);
    side(s, LIME, ring(4, Math.PI / 4, Math.PI * 2.25), 3.4, 4.8, 1.9);
    side(s, PINK, BOLT, 8.8, 4.8, 1.9);
    for (const y of [7.6, 8])
      glow.bar(y > 7.8 ? PINK : CYAN, 0.07, [s * 13.8, y, -13], [s * 13.8, y, 15]);
  }
  glow.build(root, { glow: true });
}

function speakers(root: THREE.Group): void {
  const kit = new Kit();
  const rims = new Kit();
  for (const s of [-1, 1])
    for (const [x, z] of [
      [s * 11.8, -11.4],
      [s * 12.4, 11.5],
    ] as const) {
      const f = z < 0 ? 1 : -1;
      kit.box('#1c1730', [2.6, 5, 1.8], [x, FLOOR + 2.5, z]);
      kit.box('#262040', [2.4, 1.4, 1.6], [x, FLOOR + 5.7, z]);
      for (const y of [1.3, 3.5]) {
        kit.can('#0d0a18', 0.95, 0.95, 0.1, [x, FLOOR + y, z + f * 0.92], [Math.PI / 2, 0, 0]);
        kit.ball('#3a315c', 0.36, [x, FLOOR + y, z + f * 0.95], [1, 1, 0.5]);
        rims.add(new THREE.TorusGeometry(0.95, 0.05, 6, 24), s * f < 0 ? '#b3207a' : '#1b93b0', [
          x,
          FLOOR + y,
          z + f * 0.98,
        ]);
      }
    }
  // the DJ's desk, out of the way in the left corner
  kit.box('#2a1c52', [4.4, 2.4, 1.2], [-9.4, FLOOR + 1.2, 11.6]);
  // a lattice for the moving lights
  for (const z of [-5.4, -4.6]) kit.bar('#2c2546', 0.09, [-14, 9.7, z], [14, 9.7, z]);
  for (let x = -14; x < 14; x += 1.4)
    kit.bar('#2c2546', 0.05, [x, 9.7, -5.4], [x + 1.4, 9.7, -4.6]);
  for (let i = 0; i < 6; i++) kit.can('#1c1730', 0.25, 0.42, 0.7, [(i - 2.5) * 4, 9.3, -5]);
  kit.build(root);
  rims.build(root, { glow: true });
}

/** Mirror ball, slowly turning. */
function mirrorBall(root: THREE.Group): SetPiece {
  const rnd = mulberry32(8);
  const tex = canvasTexture(256, 128, (c) => {
    c.fillStyle = '#201a3a';
    c.fillRect(0, 0, 256, 128);
    const shades = ['#5b6390', '#8f97c4', '#3f4670', '#c9d6ff', '#a85aa8', '#4aa0b8'];
    for (let i = 0; i < 512; i++) {
      c.fillStyle = shades[Math.floor(rnd() * shades.length)] as string;
      c.fillRect((i % 32) * 8 + 1, Math.floor(i / 32) * 8 + 1, 6, 6);
    }
  });
  const ball = new THREE.Mesh(new THREE.SphereGeometry(1.15, 24, 16), picture(tex));
  ball.position.set(-3.4, 7.3, -6);
  const cable = new Kit().bar('#2c2546', 0.05, [-3.4, 8.3, -6], [-3.4, 11, -6]);
  cable.build(root, { outline: false });
  root.add(ball);
  return (t, _hype, move) => {
    if (move) ball.rotation.y = t * 0.5;
  };
}

/** Bars of light on both side walls that dance with the crowd. */
function equalizer(root: THREE.Group): SetPiece {
  const n = 40;
  const mesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.1, 1, 0.42).translate(0, 0.5, 0),
    new THREE.MeshBasicMaterial({ fog: false }),
    n * 2,
  );
  const m = new THREE.Matrix4();
  const c = new THREE.Color();
  for (let i = 0; i < n * 2; i++) mesh.setColorAt(i, c.set(i % 4 < 2 ? '#7a1f63' : '#17648a'));
  mesh.frustumCulled = false;
  root.add(mesh);
  let still = false;
  return (t, hype, move) => {
    if (!move && still) return;
    still = !move;
    for (let i = 0; i < n * 2; i++) {
      const k = i % n;
      const wave = Math.sin(t * 3 * move + k * 0.9) * Math.sin(t * 2.1 * move + k * 0.37);
      const h = 0.35 + (0.5 + 0.5 * wave) * (0.9 + hype * 0.9);
      m.makeScale(1, h, 1).setPosition(i < n ? -13.8 : 13.8, FLOOR + 2.1, -11.5 + k * 0.62);
      mesh.setMatrixAt(i, m);
    }
    mesh.instanceMatrix.needsUpdate = true;
  };
}

/** A sweaty neon club with the ring in the middle of the dance floor. */
export function buildLeo(q: Quality): Arena {
  const beam = { length: 13, width: 1.7, swing: 0.3, power: 1.5 };
  return buildVenue(q, {
    lights: {
      sky: '#c3b8ff',
      ground: '#33233c',
      fill: 1.35,
      key: '#fff4ea',
      power: 2.5,
      rims: [
        [PINK, 1.6, -6, 4, -5],
        [CYAN, 2, 6, 4, -5],
      ],
    },
    ring: {
      apron: '#1a1033',
      trim: '#c4247f',
      post: '#2b2058',
      knob: CYAN,
      ropes: ['#1fa6c9', '#cfc4ff', '#cc2a88'],
      mat: danceMat,
    },
    seats: squareSeats(Math.max(2, q.crowdRows - 3), {
      r: 8.6,
      gap: 1.15,
      rise: 0.32,
      width: 1.15,
      fill: 0.9,
    }),
    crowd: {
      shirts: ['#6a2f9a', '#2f5fae', '#a02f78', '#2f8a9a', '#4a3a8a', '#8a3a5a'],
      hair: ['#c42f8a', '#2fb0c4', '#1c1430', '#7a4aca', '#1c1430', '#c4a02f'],
      light: 0.42,
      size: 1.1,
      groove: 0.75,
      sticks: [PINK, CYAN, LIME, AMBER],
    },
    beams: [-2.5, -1.5, -0.5, 0.5, 1.5, 2.5].map((k, i) => ({
      ...beam,
      at: [k * 4, 9, -5] as const,
      color: i % 2 ? CYAN : PINK,
      tilt: [k * 0.1, i % 2 ? -0.25 : 0.1] as const,
      power: Math.abs(k) < 1 ? 0.5 : beam.power,
    })),
    sprays: [
      {
        count: 26, // low haze drifting over the dance floor
        from: [
          [-9, -0.4, -8],
          [9, -0.4, -8],
          [-10, -0.4, 2],
        ],
        spread: [2.5, 0.5, 2.5],
        velocity: [0.1, 0.12, 0],
        scatter: 0.15,
        gravity: 0,
        drag: 0,
        life: 8,
        size: 3,
        colors: ['#4a2f8a', '#7a2f7a', '#2f5a8a'],
        alpha: 0.16,
        look: 'puff',
      },
    ],
    build(root) {
      buildRoom(root, {
        ...ROOM,
        backWall: clubWall,
        sideWall: clubWall,
        floor(c, s) {
          c.fillStyle = '#0f0822';
          c.fillRect(0, 0, s, s);
          for (let i = 0; i < 16; i++) {
            c.fillStyle = ['#1d0f3d', '#2a1248', '#132046', '#180c30'][(i * 7) % 4] as string;
            c.fillRect(
              (i % 4) * (s / 4) + 6,
              Math.floor(i / 4) * (s / 4) + 6,
              s / 4 - 12,
              s / 4 - 12,
            );
          }
        },
        tiles: 5,
        ceiling: '#0a0618',
      });
      neon(root);
      speakers(root);
      return [mirrorBall(root), equalizer(root)];
    },
  });
}
