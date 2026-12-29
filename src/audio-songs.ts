import type { InstrumentId } from './audio-kit';

// The game's own tunes, as text. One character is a sixteenth note:
//   '.' silence   '-' keep holding   0-9 a-z  semitones above the track's base note
//   drums: 'x' loud, 'o' soft
// A pattern repeats until the song's bars run out.

export interface Track {
  ins: InstrumentId | 'stab' | 'pad';
  pat: string;
  gain: number;
  /** Plays once the fight's tension reaches this. Below 0: from the walk-in onwards. */
  from: number;
  /** MIDI note of '0'. A track with `chords` follows the song's chord roots instead of its key. */
  base?: number;
  chords?: boolean;
  side?: 'left' | 'right';
}

export interface Song {
  bpm: number;
  /** 0 straight .. 0.66 full shuffle. */
  swing: number;
  key: number;
  /** Chord root of each bar in semitones above the key, and whether it is Major or minor. */
  roots: string;
  kinds: string;
  tracks: Track[];
}

const t = (
  ins: Track['ins'],
  gain: number,
  from: number,
  pat: string,
  more: Pick<Track, 'base' | 'chords' | 'side'> = {},
): Track => ({ ins, gain, from, pat: pat.replace(/\s/g, ''), ...more });

const low = { base: 36, chords: true };
const mid = { base: 48, chords: true };

const TITLE: Song = {
  bpm: 116,
  swing: 0.2,
  key: 0,
  roots: '05975070',
  kinds: 'MMmMMMMM',
  tracks: [
    t(
      'brass',
      0.34,
      0,
      `7--c--g-e-c.9... a--9--7-9---.... 7--c--g-j-g.e... e--c--b-7---....
       9--c--h-g-h.j... g--c--9-7---.... 5-9-c-e-h-g-e-b- c--c--c-c.......`,
      { base: 60 },
    ),
    t('mallet', 0.16, 0, '......g...j.....', { base: 72, side: 'right' }),
    t('bass', 0.42, -1, '0..0..0.7.0.a.7.', low),
    t('stab', 0.2, 0, '..x...x...x..x..', { ...mid, side: 'left' }),
    t('kick', 0.6, -1, 'x.....x.x.......x.....x.x.....x.'),
    t('snare', 0.34, -1, '....x.......x..o....x.......x.oo'),
    t('hat', 0.13, -1, 'x.o.x.o.x.o.x.oo'),
    t('crash', 0.12, 0, 'x' + '.'.repeat(127)),
  ],
};

export const SONGS: Record<string, Song> = {
  title: TITLE,
  gabby: {
    bpm: 128,
    swing: 0.6,
    key: 5,
    roots: '00502707',
    kinds: 'MMMMmMMM',
    tracks: [
      t(
        'mallet',
        0.42,
        0,
        `4.7.4.0.2.4.7... 9.7.4.2.4....... 9.c.9.5.7.9.c... 9.7.5.4.7.......
         5.9.5.2.5.9.c... b.7.2.7.b.9.7... c..7..4.c..7..4. 2.4.5.6.7.......`,
        { base: 72 },
      ),
      t('bass', 0.44, -1, '0...7...0...7.5.', low),
      t('stab', 0.24, 0, '..x...x...x...x.', { ...mid, side: 'left' }),
      t('kick', 0.6, -1, 'x.......x.......x.......x..x....'),
      t('clap', 0.28, -1, '....x.......x...'),
      t('hat', 0.14, 0, '..x...x...x...xo', { side: 'right' }),
      t('pluck', 0.2, 0.35, '....c.....7...c.....c.....j.7.c.', {
        base: 60,
        chords: true,
        side: 'right',
      }),
      t('boom', 0.34, 0.6, 'o.o...o.o.o...oox.o...o.x.o.ooxo'),
      t('brass', 0.16, 0.6, '0-------....0-0.', { base: 53, chords: true, side: 'left' }),
    ],
  },
  leo: {
    bpm: 140,
    swing: 0.08,
    key: 4,
    roots: '0035',
    kinds: 'mmMM',
    tracks: [
      t(
        'lead',
        0.3,
        0,
        `c..c.f..c.a.7... ..7.a.c.f.c.a... f..f.h..f.c.a... 9.c.e.9.c.a.7.5.
         c..c.f..h.f.c... ..j.h.f.h.f.c... a..a.c..f.c.a... 9...c...h...l...`,
        { base: 60 },
      ),
      t('acid', 0.42, -1, '0.0c..0.a.0.c.7.0.0c..0.a.c.0.ac', low),
      t('kick', 0.62, -1, 'x...x...x...x...x...x...x...x.x.'),
      t('clap', 0.28, -1, '....x.......x...'),
      t('hat', 0.12, 0, 'xooxxooxxooxxoox', { side: 'right' }),
      t('open', 0.12, 0, '..x...x...x...x.', { side: 'left' }),
      t('stab', 0.24, 0.35, 'x..x..x....x..x.', { ...mid, side: 'left' }),
      t('pluck', 0.2, 0.6, '0c7.c70c7c0.c7j.', { base: 64, chords: true, side: 'right' }),
      t('snare', 0.24, 0.6, '...........o..xo..........x.xxxx'),
    ],
  },
  ivan: {
    bpm: 84,
    swing: 0,
    key: 0,
    roots: '00870570',
    kinds: 'mmMMmmMm',
    tracks: [
      t(
        'brass',
        0.42,
        0,
        `0---3-2-0---7... 8---7---5-3-2... 3---8---c---a-8- 7---b---e---....
         c---f-e-c---7... 8-7-5---8---c--- b---e---h-e-b-7- 0---0-0-0.......`,
        { base: 48 },
      ),
      t('bass', 0.44, -1, '0...0.0.0...0.00', low),
      t('boom', 0.6, -1, 'x.......x.....o.x.......x...x.x.'),
      t('anvil', 0.24, -1, '....x.......x...'),
      t('snare', 0.2, 0, '....x..o....x.oo....x..o....xoxo', { side: 'right' }),
      t('pad', 0.3, 0.35, 'x---------------', { ...mid, side: 'left' }),
      t('pluck', 0.22, 0.6, '0.0.c.0.7.0.c.7.', { base: 60, chords: true, side: 'right' }),
      t('kick', 0.44, 0.6, 'x.xx..x.x.xx..x.'),
    ],
  },
  champ: {
    bpm: 126,
    swing: 0,
    key: 2,
    roots: '0857083a',
    kinds: 'mMmMmMMM',
    tracks: [
      t(
        'brass',
        0.38,
        0,
        `0--7-----5-7--8- a--8-----5-3-5-- 5--c-----a-c--f- e---c---b-------
         c--j-----h-j--k- m--k-----h-f-h-- j---f---a---f--- h---e---a---b---`,
        { base: 60 },
      ),
      t('bass', 0.42, -1, '0.00..0.0.00..7.', low),
      t('pluck', 0.24, 0, '0.7.c.7.0.7.c.70', { base: 60, chords: true, side: 'right' }),
      t('kick', 0.6, -1, 'x.....x.x...x...x.....x.x.x.x...'),
      t('snare', 0.34, -1, '....x.......x...'),
      t('hat', 0.12, 0, 'x.ooo.x.x.ooo.xo', { side: 'left' }),
      t('pad', 0.3, 0.35, 'x---------------', { ...mid, side: 'left' }),
      t('boom', 0.44, 0.6, 'x..o..x...oox.x.x..o..x.x.x.xxxx'),
      t('crash', 0.12, 0.6, 'x' + '.'.repeat(63)),
    ],
  },
};

/** The rival's own groove; visitors from challenge links get the bounciest one. */
export const songFor = (rivalId: string): string =>
  rivalId !== 'title' && Object.prototype.hasOwnProperty.call(SONGS, rivalId) ? rivalId : 'gabby';

export interface Note {
  ins: InstrumentId;
  /** MIDI note, or undefined for drums. */
  midi?: number;
  gain: number;
  /** Length in sixteenths. */
  len: number;
  side?: 'left' | 'right';
}

/** Which notes start on sixteenth `step` when the fight is at `level` of tension. */
export function notesAt(song: Song, step: number, level: number): Note[] {
  const bar = Math.floor(step / 16) % song.roots.length;
  const root = song.key + parseInt(song.roots[bar]!, 36);
  const out: Note[] = [];
  for (const tr of song.tracks) {
    if (level < tr.from) continue;
    const at = step % tr.pat.length;
    const c = tr.pat[at]!;
    if (c === '.' || c === '-') continue;
    let len = 1;
    while (tr.pat[at + len] === '-') len++;
    const { gain, side } = tr;
    if (tr.base === undefined) {
      out.push({ ins: tr.ins as InstrumentId, gain: c === 'o' ? gain * 0.5 : gain, len, side });
      continue;
    }
    // Following tracks fold the root down so basses and chords stay in one register.
    const shift = tr.chords ? ((root + 5) % 12) - 5 : song.key;
    const chord = tr.ins === 'stab' || tr.ins === 'pad';
    out.push({
      ins: (chord ? tr.ins + song.kinds[bar] : tr.ins) as InstrumentId,
      midi: tr.base + shift + (chord ? 0 : parseInt(c, 36)),
      gain,
      // A lone chord rings a little past its slot, which is what makes it bounce.
      len: chord && len === 1 ? 2 : len,
      side,
    });
  }
  return out;
}
