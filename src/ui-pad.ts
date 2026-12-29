import { G, P, looks } from './sim/state';

/** What the on-screen buttons should show right now. Read from the fight, never written back. */
export interface PadState {
  stars: number;
  winded: boolean;
  counter: boolean;
  down: boolean;
}

export function padState(): PadState {
  const live = G.scene === 'fight';
  const down = live && G.playerDown;
  return {
    stars: live ? P.stars : 0,
    winded: live && !down && P.winded,
    counter: live && !down && P.counterWin > 0,
    down,
  };
}

/** Returns a per-frame sync that touches the page only when something has changed. */
export function initPad(pad: HTMLElement): () => void {
  const badge = pad.querySelector<HTMLElement>('.star-count');
  let last = '';
  return () => {
    const s = padState();
    const [light, dark] = looks.player.gloves;
    const key = `${s.stars}${+s.winded}${+s.counter}${+s.down}${light}${dark}`;
    if (key === last) return;
    last = key;
    pad.style.setProperty('--glove', light);
    pad.style.setProperty('--glove-dark', dark);
    pad.toggleAttribute('data-stars', s.stars > 0);
    pad.toggleAttribute('data-winded', s.winded);
    pad.toggleAttribute('data-counter', s.counter);
    pad.toggleAttribute('data-down', s.down);
    if (badge) badge.textContent = s.stars > 0 ? String(s.stars) : '';
  };
}
