import * as THREE from 'three';
import { mulberry32 } from '../../util/math';
import type { Quality } from '../quality';
import { canvasTexture } from '../toon';
import { bowlBeams, buildBowl, buildRig } from './bowl';
import { bowlSeats } from './crowd';
import type { Arena } from './index';
import { FLOOR, Kit, picture } from './kit';
import { matBase } from './ring';
import { buildVenue } from './venue';

type Ctx = CanvasRenderingContext2D;
const GOLD = '#e8b52c';
const STAND = { r: 10, gap: 1.35, rise: 0.78, width: 1.12 };

/** The crown, centred on (0, 0) and about 2 units wide. */
function crown(c: Ctx, size: number, fill: string, jewel: string): void {
  c.save();
  c.scale(size, size);
  c.fillStyle = fill;
  c.beginPath();
  for (const [x, y] of [
    [-0.85, 0.5],
    [-1, -0.42],
    [-0.48, 0],
    [0, -0.75],
    [0.48, 0],
    [1, -0.42],
    [0.85, 0.5],
  ] as const)
    c.lineTo(x, y);
  c.closePath();
  c.fill();
  for (const [x, y] of [
    [-1, -0.48],
    [0, -0.8],
    [1, -0.48],
  ] as const) {
    c.beginPath();
    c.arc(x, y, 0.13, 0, 7);
    c.fill();
  }
  c.fillRect(-0.85, 0.58, 1.7, 0.2);
  c.fillStyle = jewel;
  for (const x of [-0.45, 0, 0.45]) {
    c.beginPath();
    c.arc(x, 0.26, x ? 0.09 : 0.13, 0, 7);
    c.fill();
  }
  c.restore();
}

function laurel(c: Ctx, r: number, color: string): void {
  c.fillStyle = color;
  for (const side of [-1, 1])
    for (let i = 0; i < 9; i++) {
      const a = Math.PI / 2 - side * (0.22 + i * 0.27);
      for (const k of [-1, 1]) {
        c.save();
        c.translate(Math.cos(a) * r, Math.sin(a) * r);
        c.rotate(a - side * (Math.PI / 2 - k * 0.55));
        c.beginPath();
        c.ellipse(r * 0.1, 0, r * 0.16, r * 0.055, 0, 0, 7);
        c.fill();
        c.restore();
      }
    }
}

function titleMat(c: Ctx, s: number): void {
  matBase(c, s, { mat: '#5a1026', line: GOLD, badge: '#430a1c', radius: 290 });
  c.strokeStyle = GOLD;
  c.lineWidth = 5;
  c.strokeRect(76, 76, s - 152, s - 152);
  for (let i = 0; i < 4; i++) {
    c.save();
    c.translate(s / 2, s / 2);
    c.rotate((i * Math.PI) / 2 + Math.PI / 4);
    c.translate(0, -520);
    c.fillStyle = GOLD;
    c.rotate(Math.PI / 4);
    c.fillRect(-26, -26, 52, 52);
    c.restore();
  }
  c.save();
  c.translate(s / 2, s / 2);
  laurel(c, 225, '#c9982a');
  c.translate(0, -6);
  crown(c, 128, '#ffd45a', '#a80f2f');
  c.restore();
}

/** Big screens on towers, gold gantries, and the crown over the far side. */
function towers(root: THREE.Group): void {
  const kit = new Kit();
  const tex = canvasTexture(512, 320, (c) => {
    const g = c.createLinearGradient(0, 0, 0, 320);
    g.addColorStop(0, '#5a1430');
    g.addColorStop(1, '#2a0a20');
    c.fillStyle = g;
    c.fillRect(0, 0, 512, 320);
    c.save();
    c.translate(256, 160);
    c.fillStyle = 'rgba(255,190,90,.10)';
    for (let i = 0; i < 12; i++) {
      c.rotate(Math.PI / 6);
      c.beginPath();
      c.moveTo(0, 0);
      c.lineTo(400, -50);
      c.lineTo(400, 50);
      c.fill();
    }
    c.restore();
    c.save();
    c.translate(256, 118);
    crown(c, 82, '#e8b52c', '#a80f2f');
    c.restore();
    c.fillStyle = '#f1dfae';
    c.font = '900 58px system-ui,sans-serif';
    c.textAlign = 'center';
    c.fillText('TITLE FIGHT', 256, 274, 480);
    c.fillStyle = 'rgba(0,0,0,.16)';
    for (let y = 0; y < 320; y += 8) c.fillRect(0, y, 512, 3);
  });
  const screen = picture(tex);
  const geo = new THREE.PlaneGeometry(5, 3.1);
  for (const [x, z, turn] of [
    [-8.6, -10.6, 0.5],
    [8.6, -10.6, -0.5],
    [-13.2, -1.4, 1.45],
    [13.2, -1.4, -1.45],
  ] as const) {
    const m = new THREE.Mesh(geo, screen);
    m.position.set(x, 4.1, z);
    m.rotation.y = turn;
    m.translateZ(0.16);
    root.add(m);
    const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
    const put = (color: string, size: [number, number, number], u: number, y: number): void => {
      kit.box(color, size, [x + cos * u, y, z - sin * u], [0, turn, 0]);
    };
    put('#1c0f1e', [5.3, 3.4, 0.24], 0, 4.1);
    for (const y of [2.38, 5.82]) put(GOLD, [5.6, 0.2, 0.36], 0, y);
    for (const u of [-2.7, 2.7]) {
      put(GOLD, [0.2, 3.6, 0.36], u, 4.1);
      put('#3a2030', [0.3, 4, 0.3], u * 0.8, FLOOR + 2);
    }
  }
  // confetti cannons on the floor by the ring
  for (const s of [-1, 1]) {
    kit.can('#8a1830', 0.44, 0.36, 2.2, [s * 7.9, FLOOR + 1.4, -5.6], [0.25, 0, s * 0.35]);
    kit.can(GOLD, 0.47, 0.47, 0.16, [s * 7.54, FLOOR + 2.4, -5.34], [0.25, 0, s * 0.35]);
    kit.box('#2a1424', [1.3, 0.5, 1.3], [s * 8.2, FLOOR + 0.2, -5.7]);
  }
  kit.build(root);

  // hanging banners between the deck and the roof
  const flag = canvasTexture(256, 512, (c) => {
    c.fillStyle = '#6a1228';
    c.beginPath();
    for (const [x, y] of [
      [0, 0],
      [256, 0],
      [256, 512],
      [128, 430],
      [0, 512],
    ] as const)
      c.lineTo(x, y);
    c.fill();
    c.strokeStyle = '#b8892a';
    c.lineWidth = 12;
    c.stroke();
    c.translate(128, 190);
    laurel(c, 82, '#b8892a');
    crown(c, 44, '#d9a93a', '#6a1228');
  });
  const cloth = picture(flag, THREE.DoubleSide);
  cloth.alphaTest = 0.5;
  const strip = new THREE.PlaneGeometry(2.4, 4.8);
  const banners = new THREE.InstancedMesh(strip, cloth, 9);
  const d = new THREE.Object3D();
  for (let i = 0; i < 9; i++) {
    const a = -Math.PI / 2 + (i - 4) * 0.62;
    d.position.set(Math.cos(a) * 14, 8.6, 1 + Math.sin(a) * 14);
    d.rotation.y = -a - Math.PI / 2;
    d.updateMatrix();
    banners.setMatrixAt(i, d.matrix);
  }
  root.add(banners);
}

/** The world title fight: the biggest, loudest, most golden hall there is. */
export function buildChamp(q: Quality): Arena {
  const rnd = mulberry32(12);
  // keep people out from behind the big screens
  const seats = bowlSeats(q.crowdRows, STAND).filter(
    ({ x, z }) => !(Math.abs(Math.abs(x) - 8.6) < 2 && Math.abs(z + 10.8) < 0.9) && rnd() < 0.99,
  );
  return buildVenue(q, {
    lights: {
      sky: '#eee9f4',
      ground: '#3a2838',
      fill: 1.4,
      key: '#fff7ea',
      power: 2.5,
      rims: [
        ['#ffd890', 1.3, -5, 6, -6],
        ['#ffc0a0', 0.6, 6, 4, -5],
      ],
    },
    ring: {
      apron: '#7a1228',
      trim: GOLD,
      post: '#b8892a',
      knob: '#ffd45a',
      ropes: ['#a8182f', '#e8b52c', '#a8182f'],
      mat: titleMat,
    },
    seats,
    crowd: {
      shirts: ['#7a2438', '#8a6a2a', '#4a2a4a', '#6a3a2a', '#3a3450', '#a08a5a'],
      hair: ['#1c1214', '#4a2c1a', '#7a5a35', '#2c1c28'],
      light: 0.46,
      size: 1,
      groove: 0.3,
      signs: ['CHAMP!', 'KO!', 'THE KING', 'BELT ME', 'GO GO!', 'WOW', '#1', 'BOOM'],
      signColors: ['#b08c3a', '#4a1020'],
    },
    beams: bowlBeams('#ffd98a', '#ff9a7a', 0.8),
    confetti: {
      count: 260,
      from: [
        [-7.4, 1, -5.3],
        [7.4, 1, -5.3],
      ],
      spread: [0.2, 0.2, 0.2],
      velocity: [0, 15, 4],
      scatter: 7,
      gravity: 5,
      drag: 1.5,
      life: 5.5,
      size: 0.3,
      colors: ['#ffd45a', '#d6263f', '#fff3d0', '#e8b52c'],
      alpha: 1,
      look: 'paper',
    },
    build(root) {
      buildBowl(root, {
        rows: q.crowdRows,
        ...STAND,
        step: '#2a1026',
        dark: '#17091a',
        people: ['#6a2c3a', '#7a5a2c', '#4a2c48', '#5a3228'],
        strip: '#c4922a',
        roof: '#0d0510',
      });
      buildRig(root, '#7a5a1f', '#fff0c0');
      towers(root);
      return [];
    },
  });
}
