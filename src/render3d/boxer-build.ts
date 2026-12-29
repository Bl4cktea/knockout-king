/** Body proportions in world units. Hand positions still come from the simulation. */
export interface Build {
  /** Idle rhythm and mannerisms; see boxer-motion.ts. */
  style: 'gabby' | 'leo' | 'ivan' | 'champ' | 'player';
  /** Height of the hip and shoulder joints. */
  hip: number;
  shoulder: number;
  /** Shoulder joint's distance from the middle. */
  span: number;
  /** Half-width and half-depth of the trunk at three heights. */
  chest: readonly [number, number];
  waist: readonly [number, number];
  seat: readonly [number, number];
  /** How far the stomach sticks out. */
  belly: number;
  neck: number;
  /** Slope of the muscle between neck and shoulder. */
  trap: number;
  /** Limb thickness. */
  upper: number;
  fore: number;
  thigh: number;
  calf: number;
  /** Shortest length of each half of the arm: long arms keep their elbows out. */
  reach: number;
  /** Centre of the head above the standard height, and its size. */
  headUp: number;
  headSize: number;
  /** Half the distance between the feet. */
  stance: number;
  gloves: number;
}

const base: Build = {
  style: 'champ',
  hip: 1.3,
  shoulder: 2.34,
  span: 0.94,
  chest: [0.88, 0.58],
  waist: [0.64, 0.45],
  seat: [0.68, 0.5],
  belly: 0,
  neck: 0.29,
  trap: 0.12,
  upper: 0.22,
  fore: 0.22,
  thigh: 0.27,
  calf: 0.22,
  reach: 0.74,
  headUp: 0.04,
  headSize: 1,
  stance: 0.46,
  gloves: 1,
};

const BUILDS: Record<string, Build> = {
  // All neck, elbows and legs.
  gabby: {
    ...base,
    style: 'gabby',
    hip: 1.56,
    shoulder: 2.42,
    span: 0.74,
    chest: [0.62, 0.42],
    waist: [0.43, 0.32],
    seat: [0.5, 0.39],
    neck: 0.2,
    trap: 0.02,
    upper: 0.15,
    fore: 0.155,
    thigh: 0.18,
    calf: 0.15,
    reach: 0.84,
    headUp: 0.22,
    headSize: 0.92,
    stance: 0.36,
    gloves: 0.96,
  },
  // Lean and wiry in a wide, low, ready stance.
  leo: {
    ...base,
    style: 'leo',
    hip: 1.22,
    shoulder: 2.2,
    span: 0.84,
    chest: [0.74, 0.47],
    waist: [0.48, 0.35],
    seat: [0.55, 0.42],
    neck: 0.23,
    trap: 0.05,
    upper: 0.19,
    fore: 0.18,
    thigh: 0.23,
    calf: 0.18,
    reach: 0.76,
    headUp: -0.1,
    headSize: 0.95,
    stance: 0.66,
  },
  // A wardrobe on two small feet.
  ivan: {
    ...base,
    style: 'ivan',
    hip: 1.26,
    shoulder: 2.48,
    span: 1.42,
    chest: [1.36, 0.86],
    waist: [1.06, 0.78],
    seat: [0.94, 0.7],
    belly: 0.24,
    neck: 0.46,
    trap: 0.3,
    upper: 0.36,
    fore: 0.35,
    thigh: 0.37,
    calf: 0.28,
    reach: 0.86,
    headUp: 0.3,
    headSize: 0.86,
    stance: 0.62,
    gloves: 1.16,
  },
  // Heroic: twice as wide at the shoulder as at the waist.
  champ: {
    ...base,
    hip: 1.4,
    shoulder: 2.46,
    span: 1.2,
    chest: [1.12, 0.66],
    waist: [0.58, 0.42],
    seat: [0.64, 0.48],
    neck: 0.37,
    trap: 0.24,
    upper: 0.29,
    fore: 0.27,
    thigh: 0.31,
    calf: 0.25,
    reach: 0.8,
    headUp: 0.12,
    headSize: 0.95,
    stance: 0.54,
    gloves: 1.05,
  },
  // Compact and sturdy, built to be watched from behind.
  player: {
    ...base,
    style: 'player',
    hip: 1.2,
    shoulder: 2.24,
    span: 0.98,
    chest: [0.92, 0.56],
    waist: [0.62, 0.44],
    seat: [0.66, 0.5],
    neck: 0.28,
    trap: 0.15,
    upper: 0.24,
    fore: 0.22,
    headUp: 0,
    stance: 0.5,
  },
};

/** The body for a fighter id. Shared challengers and unknown ids get an all-round boxer. */
export const buildFor = (id = ''): Build =>
  (Object.prototype.hasOwnProperty.call(BUILDS, id) ? BUILDS[id] : base) ?? base;
