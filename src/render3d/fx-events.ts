import { G, O, P } from '../sim/state';

/** Things worth reacting to, worked out by comparing the simulation with how it was a step ago. */
export type Moment =
  | 'jab'
  | 'counter'
  | 'star'
  | 'guard' // the rival covered up against your punch
  | 'whiff'
  | 'perfect'
  | 'hurt'
  | 'block' // you covered up against theirs
  | 'dodge'
  | 'down'
  | 'thud' // the rival's back meets the mat
  | 'playerDown';

/** How far through the fall (O.downY, 0..330) the body counts as landed. */
const LANDED = 300;

export class FightEvents {
  private readonly out: Moment[] = [];
  private punch = P.punch;
  private flash = 0;
  private counter = 0;
  private strikeDone = true;
  private down = false;
  private landed = false;
  private playerDown = false;

  /** Call once after every simulation step. The list is reused, so don't keep it. */
  read(): readonly Moment[] {
    const { out } = this;
    out.length = 0;
    const down = O.st === 'down';
    const landed = down && O.downY > LANDED;
    const flat = G.playerDown || G.scene === 'lose';
    // A bout that was just reset is not a moment.
    if (G.scene === 'fight' || G.scene === 'win' || G.scene === 'lose') {
      const thrown = P.punch !== null && P.punch !== this.punch;
      if (O.flash > this.flash) {
        // Counters leave no flag behind, only a stronger knock than a jab's 12.
        out.push(P.punch?.big ? 'star' : Math.abs(O.knock) > 15 ? 'counter' : 'jab');
      } else if (thrown) out.push(down || O.st === 'getup' ? 'whiff' : 'guard');
      if (P.counterWin > this.counter + 0.5) out.push('perfect');
      if (O.strikeDone && !this.strikeDone) {
        out.push(O.result === 'block' ? 'block' : O.result === 'dodge' ? 'dodge' : 'hurt');
      }
      if (down && !this.down) out.push('down');
      if (landed && !this.landed) out.push('thud');
      if (flat && !this.playerDown) out.push('playerDown');
    }
    this.punch = P.punch;
    this.flash = O.flash;
    this.counter = P.counterWin;
    this.strikeDone = O.strikeDone;
    this.down = down;
    this.landed = landed;
    this.playerDown = flat;
    return out;
  }
}
