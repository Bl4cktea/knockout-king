import type { Quality } from '../quality';
import { bowlSeats } from './crowd';
import { bowlBeams, buildBowl, buildRig } from './bowl';
import type { Arena } from './index';
import { matBase } from './ring';
import { buildVenue } from './venue';

const STAND = { r: 10, gap: 1.5, rise: 0.8, width: 1.15 };

/** The house hall, for challengers without a venue of their own: blue mat, red apron. */
export function buildClassic(q: Quality): Arena {
  return buildVenue(q, {
    lights: {
      sky: '#aab8ff',
      ground: '#2b1d4a',
      fill: 1.5,
      key: '#fff1d0',
      power: 2.6,
      rims: [['#5fa8ff', 1.4, -5, 5, -6]],
    },
    ring: {
      apron: '#b3202f',
      trim: '#ffd23f',
      post: '#4654a3',
      knob: '#ffd23f',
      ropes: ['#3a86ff', '#f1f3f9', '#e63946'],
      mat(c, s) {
        matBase(c, s, { mat: '#3346c4', line: '#ffd23f', badge: '#2a3aa8' });
        c.fillStyle = '#ffd23f';
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.font = '900 250px system-ui,sans-serif';
        c.fillText('KK', s / 2, s / 2 + 16);
      },
    },
    seats: bowlSeats(q.crowdRows, STAND),
    crowd: {
      shirts: ['#7a3b8f', '#3b5a9f', '#9f3b52', '#3b8f7a', '#8f7a3b', '#555a78'],
      hair: ['#1c1420', '#4a2f1d', '#7a5a35', '#2d3560'],
      light: 0.42,
      size: 1,
      groove: 0.25,
      signs: ['KO!', 'GO GO!', 'BONK!', 'HIT IT', 'WOW', 'JAB JAB', 'BOOM', 'YES!'],
    },
    beams: bowlBeams('#8fb4ff', '#ffd98a', 0.7),
    build(root) {
      buildBowl(root, {
        rows: q.crowdRows,
        ...STAND,
        step: '#161b45',
        dark: '#090c26',
        people: ['#3a3568', '#2c4270', '#573050', '#4a3a58'],
        strip: '#3a55b8',
        roof: '#070919',
      });
      buildRig(root, '#2a2f55', '#ffe9b0');
      return [];
    },
  });
}
