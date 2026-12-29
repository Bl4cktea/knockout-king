import { buzz, chime, hiss, loopable, mix, seeded, singer, thump } from './audio-synth';
import type { Rand, Voice } from './audio-synth';

// Recipes for every sound in the game. Each one draws a single buffer; see audio-synth.ts.

type Data = Float32Array<ArrayBuffer>;
type Recipe = (sr: number, rnd: Rand) => Data;
type Part = [number, Voice];

const midi = (n: number): number => 440 * 2 ** ((n - 69) / 12);
const BELL = [
  [0.5, 0.5, 1.5],
  [1, 1, 1.1],
  [1.19, 0.45, 0.8],
  [1.56, 0.3, 0.6],
  [2, 0.5, 0.45],
  [2.66, 0.35, 0.25],
  [4.1, 0.25, 0.08],
] as const;
const SPARK = [
  [1, 1, 0.16],
  [2, 0.35, 0.09],
  [3.01, 0.2, 0.05],
] as const;

/** Snap (glove leather), body (weight) and tail (hall) of a hit. */
const hit = (sr: number, r: Rand, bright: number, deep: number, len: number): Part[] => [
  [0, hiss(sr, r, 900, bright, 0.012, 1.1)],
  [0.002, hiss(sr, r, 180, bright * 0.35, 0.05 * len, 1.3)],
  [0, thump(sr, deep * 3.2, deep, 0.022, 0.1 * len, 1.5)],
  [0.004, thump(sr, deep * 5, deep * 2.1, 0.015, 0.045 * len, 0.7)],
];

const tune = (notes: readonly number[], gap: number, make: (f: number, i: number) => Voice) =>
  notes.map((n, i): Part => [i * gap, make(midi(n), i)]);

const SFX_RECIPES = {
  punch: (sr, r) => mix(sr, 0.34, hit(sr, r, 5200, 88, 1), 1.6, 0.5),
  counter: (sr, r) =>
    mix(
      sr,
      0.5,
      [
        ...hit(sr, r, 7000, 80, 1.4),
        [0.012, chime(1245, SPARK, 0.35)],
        [0.04, chime(1865, SPARK, 0.25)],
      ],
      1.8,
      0.6,
    ),
  heavy: (sr, r) =>
    mix(
      sr,
      0.95,
      [
        ...hit(sr, r, 6000, 58, 2.6),
        [0, thump(sr, 190, 42, 0.05, 0.3, 1.2)],
        [0.01, hiss(sr, r, 90, 900, 0.16, 1)],
        [0.03, hiss(sr, r, 1500, 5000, 0.12, 0.25)],
      ],
      2.2,
      0.8,
    ),
  // A body landing on boards: low boom, then a rattle.
  thud: (sr, r) =>
    mix(
      sr,
      1,
      [
        [0, thump(sr, 130, 46, 0.04, 0.26, 1.4)],
        [0, hiss(sr, r, 60, 500, 0.12, 1.2)],
        [0.09, thump(sr, 110, 60, 0.03, 0.1, 0.6)],
        [0.1, hiss(sr, r, 200, 1400, 0.05, 0.5)],
        [0.17, hiss(sr, r, 300, 1100, 0.04, 0.3)],
      ],
      1.8,
      0.8,
    ),
  block: (sr, r) =>
    mix(
      sr,
      0.3,
      [
        [
          0,
          chime(
            610,
            [
              [1, 1, 0.04],
              [2.76, 0.7, 0.05],
              [5.4, 0.4, 0.02],
            ],
            0.7,
          ),
        ],
        [0, hiss(sr, r, 700, 3800, 0.02, 1)],
        [0, thump(sr, 260, 150, 0.02, 0.05, 0.8)],
      ],
      1.4,
      0.4,
    ),
  whiff: (sr, r) =>
    mix(sr, 0.24, [
      [0, hiss(sr, r, 700, 4200, 0.05, 1, 0.05, 900)],
      [0.02, hiss(sr, r, 300, 1200, 0.06, 0.4, 0.04)],
    ]),
  perfect: (sr) =>
    mix(
      sr,
      0.6,
      tune([84, 91, 96], 0.045, (f) => chime(f, SPARK, 0.6)),
      1,
      0.8,
    ),
  winded: (sr, r) =>
    mix(
      sr,
      0.55,
      [0, 0.2].flatMap((at, i): Part[] => [
        [
          at,
          singer(
            sr,
            { f: 210 - i * 40, to: 130, slide: 0.1, decay: 0.09, attack: 0.03, cut: 2500 },
            500,
            950,
          ),
        ],
        [at, hiss(sr, r, 500, 2200, 0.08, 0.35, 0.05)],
      ]),
      2,
    ),
  rally: (sr, r) =>
    mix(sr, 0.12, [
      [0, buzz(sr, { f: 330, to: 640, slide: 0.03, decay: 0.035, cut: 1800, width: 0.5 })],
      [0, hiss(sr, r, 300, 1500, 0.015, 0.6)],
    ]),
  getup: (sr) =>
    mix(
      sr,
      0.8,
      tune([60, 64, 67, 72, 76], 0.06, (f, i) =>
        buzz(sr, { f, decay: i === 4 ? 0.2 : 0.08, cut: 900, open: 3000, width: 0.4 }),
      ),
      1.2,
      0.5,
    ),
  hurt: (sr, r) =>
    mix(
      sr,
      0.5,
      [
        ...hit(sr, r, 3600, 66, 1.8),
        [0.01, buzz(sr, { f: 190, to: 62, slide: 0.07, decay: 0.11, cut: 900, amp: 1.1 })],
      ],
      2,
      0.5,
    ),
  // The warning before every attack: the same two rising notes the game always had, never varied.
  tele: (sr) =>
    mix(
      sr,
      0.2,
      [520, 780].map((f, i): Part => [
        i * 0.07,
        (t) =>
          t < 0.078
            ? Math.min(1, t / 0.002, (0.078 - t) / 0.01) *
              Math.tanh(4 * Math.sin(2 * Math.PI * f * t))
            : 0,
      ]),
    ),
  star: (sr) =>
    mix(
      sr,
      0.75,
      tune([79, 84, 88, 91, 96], 0.05, (f) => chime(f, SPARK, 0.6)),
      1,
      0.7,
    ),
  bell: (sr) =>
    mix(
      sr,
      2.2,
      [
        [0, chime(880, BELL, 0.5)],
        [0.24, chime(880, BELL, 0.6)],
      ],
      1.2,
      0.3,
    ),
  count: (sr, r) =>
    mix(
      sr,
      0.28,
      [
        [0, thump(sr, 420, 230, 0.015, 0.06, 1)],
        [
          0,
          chime(690, [
            [1, 0.5, 0.03],
            [2.3, 0.3, 0.015],
          ]),
        ],
        [0, hiss(sr, r, 900, 3500, 0.008, 0.7)],
      ],
      1.4,
      0.5,
    ),
  // Fanfare in C, the key of the title tune that follows it.
  win: (sr, r) =>
    mix(
      sr,
      2.1,
      [
        ...[
          [0, 67],
          [0.13, 67],
          [0.26, 72],
          [0.52, 69],
          [0.65, 72],
          [0.78, 77],
          [1.04, 76],
          [1.04, 72],
          [1.04, 67],
        ].map(([at, n]): Part => [
          at!,
          buzz(sr, {
            f: midi(n!),
            decay: at! > 1 ? 0.45 : 0.14,
            attack: 0.012,
            cut: 700,
            open: 3200,
            close: 0.25,
            vib: 0.004,
            amp: 0.6,
          }),
        ]),
        [1.04, thump(sr, 160, 65, 0.04, 0.35, 0.8)],
        [1.04, hiss(sr, r, 5000, 12000, 0.4, 0.4)],
      ],
      1.2,
      0.6,
    ),
  trophy: (sr) =>
    mix(
      sr,
      1.1,
      tune([84, 88, 91, 96, 100, 103], 0.065, (f) => chime(f, SPARK, 0.5)),
      1,
      1,
    ),
  lose: (sr) =>
    mix(
      sr,
      2.1,
      [
        [0, 63],
        [0.3, 62],
        [0.6, 60],
        [0.9, 55],
        [0.9, 51],
        [0.9, 48],
      ].map(([at, n]): Part => [
        at!,
        buzz(sr, {
          f: midi(n!),
          to: midi(n!) * (at! > 0.8 ? 0.97 : 1),
          slide: 0.5,
          decay: at! > 0.8 ? 0.5 : 0.2,
          attack: 0.02,
          cut: 500,
          open: 1300,
          close: 0.2,
          vib: 0.008,
          amp: 0.6,
        }),
      ]),
      1.2,
      0.6,
    ),
  heart: (sr) =>
    mix(
      sr,
      0.42,
      [
        [0, thump(sr, 130, 58, 0.02, 0.06, 1)],
        [0.17, thump(sr, 110, 50, 0.02, 0.07, 0.7)],
      ],
      1.8,
    ),
} satisfies Record<string, Recipe>;

export type SfxId = keyof typeof SFX_RECIPES;

export interface SfxSpec {
  gain: number;
  /** Different drawings to pick from, never the same one twice running. */
  takes: number;
  /** Random pitch, in semitones either way, and random level, in dB either way. */
  semis: number;
  db: number;
  /** How much it excites the crowd. */
  hype: number;
  /** Starts this much later. */
  delay?: number;
}

const s = (gain: number, takes = 1, semis = 0, db = 0, hype = 0, delay = 0): SfxSpec => ({
  gain,
  takes,
  semis,
  db,
  hype,
  delay,
});

export const SFX: Record<SfxId, SfxSpec> = {
  punch: s(0.5, 4, 1.2, 1.5, 0.1),
  counter: s(0.6, 2, 0.5, 1, 0.3),
  heavy: s(0.85, 2, 0.6, 0.7, 0.5),
  thud: s(0.8, 2, 0.7, 0.7, 0.3),
  block: s(0.3, 3, 1, 1.5),
  whiff: s(0.16, 3, 2, 2),
  perfect: s(0.26, 1, 0, 0.5, 0.3),
  winded: s(0.35, 1, 0.8, 1),
  rally: s(0.24, 1, 1.5, 1),
  getup: s(0.32, 1, 0, 0, 0.6),
  hurt: s(0.6, 3, 1, 1, 0.15),
  tele: s(0.34),
  star: s(0.22, 1, 0, 0.5, 0.15),
  bell: s(0.36, 1, 0, 0, 0.5),
  count: s(0.34, 1, 0.3, 0.5),
  win: s(0.42, 1, 0, 0, 1),
  trophy: s(0.2, 1, 0, 0, 0, 1.3),
  lose: s(0.4),
  heart: s(0.6, 1, 0.3, 1),
};

const RATE = 44100;
/** Crowd sounds are drawn at a lower rate: they hold nothing above 5 kHz and are the longest. */
const CROWD_RATE = 16000;

/** People singing one vowel together, each a little off from the others. */
function voices(r: Rand, n: number, o: Shout, f1: number, f2: number): Part[] {
  return Array.from({ length: n }, (): Part => {
    const f = 105 * 2 ** (r() * 1.6);
    return [
      r() * o.spread,
      singer(
        CROWD_RATE,
        {
          ...o,
          f: f * o.from,
          to: f,
          decay: o.decay * (0.7 + r() * 0.6),
          amp: 0.5,
          vib: 0.02 * r(),
        },
        f1 * (0.85 + r() * 0.3),
        f2 * (0.85 + r() * 0.3),
      ),
    ];
  });
}
interface Shout {
  from: number;
  spread: number;
  slide: number;
  attack: number;
  decay: number;
  cut: number;
}

const claps = (r: Rand, n: number, from: number, len: number): Part[] =>
  Array.from({ length: n }, (): Part => [
    from + r() * len,
    hiss(CROWD_RATE, r, 700 + r() * 500, 3200, 0.012, 0.25 + r() * 0.3),
  ]);

const CROWD_RECIPES = {
  roar: (sr, r) =>
    mix(
      sr,
      3.2,
      [
        [0, hiss(sr, r, 350, 2600, 1, 1.1, 0.3, 1100)],
        ...voices(
          r,
          7,
          { from: 0.72, spread: 0.3, slide: 0.18, attack: 0.15, decay: 0.8, cut: 3000 },
          720,
          1250,
        ),
        ...claps(r, 40, 0.5, 2.4),
      ],
      1.3,
      0.5,
    ),
  cheer: (sr, r) =>
    mix(
      sr,
      1.4,
      [
        [0, hiss(sr, r, 400, 2200, 0.35, 0.6, 0.12)],
        ...voices(
          r,
          4,
          { from: 0.8, spread: 0.25, slide: 0.1, attack: 0.05, decay: 0.3, cut: 2600 },
          680,
          1200,
        ),
        ...claps(r, 12, 0.1, 0.9),
      ],
      1.2,
      0.5,
    ),
  gasp: (sr, r) =>
    mix(
      sr,
      1.5,
      [
        [0, hiss(sr, r, 600, 2600, 0.12, 0.9, 0.09, 1200)],
        ...voices(
          r,
          7,
          { from: 1.25, spread: 0.08, slide: 0.3, attack: 0.07, decay: 0.38, cut: 1500 },
          430,
          820,
        ),
      ],
      1.2,
      0.6,
    ),
} satisfies Record<string, Recipe>;

export type CrowdId = keyof typeof CROWD_RECIPES;
const CROWD_IDS = Object.keys(CROWD_RECIPES) as CrowdId[];

type BedId = 'bed1' | 'bed2';

/** Steady hubbub of `sec` seconds: bands of noise that swell at the pace of speech. */
function murmur(sec: number, seed: number): Data {
  const sr = CROWD_RATE;
  const r = seeded(seed);
  const over = Math.round(0.4 * sr);
  const parts = [320, 520, 850].map((f): Part => {
    const band = hiss(sr, r, f * 0.75, f * 1.4, 1e6);
    let level = 0.5;
    let goal = 0.5;
    let left = 0;
    return [
      0,
      (t) => {
        if (left-- <= 0) {
          goal = 0.25 + r() ** 2;
          left = (0.08 + r() * 0.22) * sr;
        }
        level += (goal - level) * 0.0012;
        return band(t) * level;
      },
    ];
  });
  return loopable(mix(sr, sec + 0.4, parts, 1.5), over);
}

// Instruments, drawn at the pitch in ROOTS and sped up or slowed down for other notes.
const chord = (sr: number, steps: readonly number[], o: Omit<Parameters<typeof buzz>[1], 'f'>) =>
  steps.flatMap((n) =>
    [-0.06, 0.06].map((d): Part => [0, buzz(sr, { ...o, f: midi(48 + n + d) })]),
  );
const STAB = { decay: 0.13, cut: 700, open: 2600, close: 0.06, amp: 0.3 };
const PAD = { decay: 1.1, attack: 0.08, cut: 900, open: 700, close: 0.5, amp: 0.3 };
const MAJOR = [0, 4, 7, 12];
const MINOR = [0, 3, 7, 12];

const INSTRUMENT_RECIPES = {
  kick: (sr, r) =>
    mix(
      sr,
      0.3,
      [
        [0, thump(sr, 210, 52, 0.022, 0.1, 1.3)],
        [0, hiss(sr, r, 1000, 4500, 0.005, 0.5)],
      ],
      1.6,
    ),
  boom: (sr, r) =>
    mix(
      sr,
      0.7,
      [
        [0, thump(sr, 150, 62, 0.04, 0.22, 1.3)],
        [0, thump(sr, 260, 124, 0.03, 0.08, 0.5)],
        [0, hiss(sr, r, 100, 900, 0.03, 0.6)],
      ],
      1.6,
      0.5,
    ),
  snare: (sr, r) =>
    mix(
      sr,
      0.24,
      [
        [0, hiss(sr, r, 1200, 8000, 0.06, 1)],
        [0, thump(sr, 330, 190, 0.015, 0.05, 0.9)],
      ],
      1.5,
      0.3,
    ),
  clap: (sr, r) =>
    mix(
      sr,
      0.26,
      [0, 0.011, 0.023].map((d, i): Part => [d, hiss(sr, r, 900, 5000, i < 2 ? 0.006 : 0.06, 1)]),
      1.5,
      0.4,
    ),
  hat: (sr, r) => mix(sr, 0.07, [[0, hiss(sr, r, 7000, 15000, 0.014)]]),
  open: (sr, r) => mix(sr, 0.25, [[0, hiss(sr, r, 6000, 14000, 0.07)]]),
  crash: (sr, r) => mix(sr, 1.6, [[0, hiss(sr, r, 4000, 13000, 0.45)]]),
  // Hammer on steel, for the heavy march.
  anvil: (sr, r) =>
    mix(
      sr,
      0.6,
      [
        [
          0,
          chime(1130, [
            [1, 0.6, 0.12],
            [1.51, 0.5, 0.1],
            [2.43, 0.4, 0.05],
          ]),
        ],
        [0, hiss(sr, r, 1500, 7000, 0.02, 0.8)],
        [0, thump(sr, 240, 140, 0.02, 0.07, 0.8)],
      ],
      1.3,
      0.6,
    ),
  bass: (sr) =>
    mix(
      sr,
      0.7,
      [
        [0, buzz(sr, { f: midi(36), decay: 0.3, cut: 300, open: 1500, close: 0.05, q: 1 })],
        [0, thump(sr, 65.4, 65.4, 1, 0.35, 0.5)],
      ],
      1.5,
    ),
  acid: (sr) =>
    mix(
      sr,
      0.5,
      [
        [
          0,
          buzz(sr, {
            f: midi(36),
            decay: 0.22,
            cut: 260,
            open: 3200,
            close: 0.05,
            q: 3.5,
            width: 0.5,
          }),
        ],
        [0, thump(sr, 65.4, 65.4, 1, 0.25, 0.4)],
      ],
      1.6,
    ),
  brass: (sr) =>
    mix(
      sr,
      1.8,
      [-0.08, 0.07].map((d): Part => [
        0,
        buzz(sr, {
          f: midi(60 + d),
          attack: 0.02,
          decay: 1.4,
          cut: 900,
          open: 2600,
          close: 0.16,
          vib: 0.004,
        }),
      ]),
      1.2,
    ),
  lead: (sr) =>
    mix(sr, 1, [
      [
        0,
        buzz(sr, {
          f: midi(66),
          decay: 0.5,
          cut: 1500,
          open: 3500,
          close: 0.12,
          width: 0.25,
          vib: 0.006,
        }),
      ],
      [0, buzz(sr, { f: midi(66.08), decay: 0.4, cut: 1200, amp: 0.6 })],
    ]),
  mallet: (sr, r) =>
    mix(sr, 0.5, [
      [
        0,
        chime(midi(72), [
          [1, 1, 0.16],
          [3.93, 0.35, 0.05],
          [9.2, 0.12, 0.015],
        ]),
      ],
      [0, hiss(sr, r, 800, 3000, 0.004, 0.4)],
    ]),
  pluck: (sr) =>
    mix(sr, 0.3, [[0, buzz(sr, { f: midi(66), decay: 0.08, cut: 500, open: 4000, close: 0.03 })]]),
  stabM: (sr) => mix(sr, 0.45, chord(sr, MAJOR, STAB), 1.2),
  stabm: (sr) => mix(sr, 0.45, chord(sr, MINOR, STAB), 1.2),
  padM: (sr) => mix(sr, 2, chord(sr, MAJOR, PAD), 1.1),
  padm: (sr) => mix(sr, 2, chord(sr, MINOR, PAD), 1.1),
} satisfies Record<string, Recipe>;

export type InstrumentId = keyof typeof INSTRUMENT_RECIPES;

/** The note each pitched instrument was drawn at. Drums are always played as drawn. */
export const ROOTS: Partial<Record<InstrumentId, number>> = {
  bass: 36,
  acid: 36,
  brass: 60,
  lead: 66,
  mallet: 72,
  pluck: 66,
  stabM: 48,
  stabm: 48,
  padM: 48,
  padm: 48,
};

export type SoundId = SfxId | CrowdId | BedId | InstrumentId;

const RECIPES: Record<SfxId | CrowdId | InstrumentId, Recipe> = {
  ...SFX_RECIPES,
  ...CROWD_RECIPES,
  ...INSTRUMENT_RECIPES,
};

/** Samples per second of a drawn sound. */
export const rateOf = (id: SoundId): number =>
  id === 'bed1' || id === 'bed2' || Object.prototype.hasOwnProperty.call(CROWD_RECIPES, id)
    ? CROWD_RATE
    : RATE;

/** Draw one take of a sound. Always the same result for the same input. */
export function draw(id: SoundId, take: number): Data {
  // Loops of unrelated lengths take minutes to line up again.
  if (id === 'bed1') return murmur(4.3, 11);
  if (id === 'bed2') return murmur(5.9, 29);
  const seed = id.length * 131 + id.charCodeAt(0) * 17 + take * 7919 + 3;
  return RECIPES[id](rateOf(id), seeded(seed));
}

/** Everything there is to draw, most urgent first. */
export const ALL_SOUNDS: [SoundId, number][] = [
  ...(Object.keys(SFX) as SfxId[]).flatMap((id) =>
    Array.from({ length: SFX[id].takes }, (_, i): [SoundId, number] => [id, i]),
  ),
  ...(Object.keys(INSTRUMENT_RECIPES) as InstrumentId[]).map((id): [SoundId, number] => [id, 0]),
  ['bed1', 0],
  ['bed2', 0],
  ...CROWD_IDS.flatMap((id): [SoundId, number][] => [
    [id, 0],
    [id, 1],
  ]),
];
