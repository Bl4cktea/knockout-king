// Difficulty ladder: human-like bots play many seeded bouts against each rival.
// Deterministic (fixed seeds), so it guards the tuning in src/fighters/champ.ts without flaking.
import { describe, expect, it } from 'vitest';
import { STEP } from '../src/config';
import { ROSTER } from '../src/fighters/champ';
import type { FighterData } from '../src/fighters/types';
import { press } from '../src/sim/combat';
import { newFight, selectFighter } from '../src/sim/flow';
import { G, O, P, held } from '../src/sim/state';
import { step } from '../src/sim/step';
import { mulberry32 } from '../src/util/math';
import { setRandom } from '../src/util/random';

interface Skill {
  react: number; // fastest they can respond to a wind-up, seconds
  aim: number; // how long before impact they aim to dodge (the game rewards late dodges)
  jitter: number; // timing spread around that aim
  wrong: number; // chance to dodge the wrong way
  miss: number; // chance to not react at all
  punchDelay: number; // how late they start punching an opening
}
const NOVICE: Skill = {
  react: 0.3,
  aim: 0.3,
  jitter: 0.14,
  wrong: 0.15,
  miss: 0.1,
  punchDelay: 0.3,
};
const AVERAGE: Skill = {
  react: 0.25,
  aim: 0.22,
  jitter: 0.09,
  wrong: 0.08,
  miss: 0.05,
  punchDelay: 0.2,
};
const SKILLED: Skill = {
  react: 0.2,
  aim: 0.16,
  jitter: 0.05,
  wrong: 0.03,
  miss: 0.02,
  punchDelay: 0.12,
};

function humanBot(s: Skill, rng: () => number) {
  let teleSeen = false;
  let plan: { at: number; dir: 'dl' | 'dr' | null } | null = null;
  let openSince = -1;
  let nextPunch = 0;
  let flip = false;
  const gauss = (): number => (rng() + rng() + rng() - 1.5) * 2 * s.jitter;
  return (t: number): void => {
    if (G.playerDown) {
      press('pl'); // mash to rise
      return;
    }
    if (G.scene !== 'fight') return;
    if (O.st === 'tele') {
      if (!teleSeen) {
        teleSeen = true;
        const roll = rng();
        const right = O.atk === 'L' ? 'dr' : O.atk === 'R' ? 'dl' : rng() < 0.5 ? 'dl' : 'dr';
        const wrongWay = right === 'dr' ? 'dl' : 'dr';
        plan = {
          at: t + Math.max(s.react, O.teleDur - s.aim + gauss()),
          dir: roll < s.miss ? null : roll < s.miss + s.wrong ? wrongWay : right,
        };
      }
      if (plan?.dir && t >= plan.at) {
        press(plan.dir);
        plan.dir = null;
      }
    } else teleSeen = false;
    const open = O.st === 'taunt' || O.st === 'recover' || O.st === 'stunned';
    if (!open) {
      openSince = -1;
      return;
    }
    if (openSince < 0) openSince = t;
    if (t - openSince >= s.punchDelay && t >= nextPunch) {
      nextPunch = t + 0.18;
      flip = !flip;
      press(P.stars > 0 && O.st !== 'stunned' ? 'star' : flip ? 'pl' : 'pr');
    }
  };
}

function bout(seed: number, f: FighterData, s: Skill): boolean {
  setRandom(mulberry32(seed));
  Object.assign(G, { scene: 'title', wait: 0, paused: false, shake: 0, freeze: 0, time: 0 });
  G.banner = null;
  held.blk = false;
  selectFighter(f);
  newFight(f);
  const bot = humanBot(s, mulberry32(seed * 7 + 3));
  for (let n = 0; n < 600 / STEP && G.scene !== 'win' && G.scene !== 'lose'; n++) {
    bot(n * STEP);
    step(STEP);
  }
  return G.scene === 'win';
}

const N = 40;
const winRate = (f: FighterData, s: Skill): number =>
  Array.from({ length: N }, (_, i) => bout(1000 + i, f, s)).filter(Boolean).length / N;

describe('difficulty ladder', () => {
  const rates = ROSTER.map((f) => ({
    id: f.id,
    novice: winRate(f, NOVICE),
    average: winRate(f, AVERAGE),
    skilled: winRate(f, SKILLED),
  }));

  it('gets harder rival by rival for an average player', () => {
    for (let i = 1; i < rates.length; i++) {
      expect(rates[i]?.average).toBeLessThan(rates[i - 1]?.average ?? 1);
    }
  });

  it('the tutorial rival is beatable by a novice, the champ is not a pushover', () => {
    expect(rates[0]?.novice).toBeGreaterThanOrEqual(0.5);
    expect(rates.at(-1)?.average).toBeLessThanOrEqual(0.45);
  });

  it('a skilled player can still beat everyone', () => {
    for (const r of rates) expect(r.skilled).toBeGreaterThanOrEqual(0.9);
  });
});
