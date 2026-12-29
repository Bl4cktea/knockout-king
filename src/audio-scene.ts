/** What the music and crowd need to know about the bout, refreshed every frame. */
export interface AudioScene {
  scene: 'title' | 'intro' | 'fight' | 'win' | 'lose';
  paused: boolean;
  rivalId: string;
  /** The rival is on the canvas. */
  rivalDown: boolean;
  /** You are on the canvas. */
  playerDown: boolean;
  /** A perfect-dodge counter window is open. */
  counter: boolean;
  /** 0 (fresh) .. 1 (either boxer nearly out). */
  tension: number;
  /** 0 (fresh) .. 1 (you are nearly out). Drives the heartbeat. */
  danger?: number;
  /** Speed of the fight: below 1 in slow motion. */
  rate: number;
}
