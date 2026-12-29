import { ac } from './audio';
import { HoldTracker } from './input-tracker';
import { isReducedMotion } from './settings';
import { press } from './sim/combat';
import { G, held } from './sim/state';
import type { Action } from './sim/state';

const KEYS: Record<string, Action> = {
  ArrowLeft: 'dl',
  a: 'dl',
  ArrowRight: 'dr',
  d: 'dr',
  ArrowDown: 'blk',
  s: 'blk',
  z: 'pl',
  j: 'pl',
  x: 'pr',
  k: 'pr',
  ' ': 'star',
  ArrowUp: 'star',
  w: 'star',
  Enter: 'start',
};

const tracker = new HoldTracker();
const syncHeld = (): void => {
  held.blk = tracker.isHeld('blk');
};

/** The "challenges you" card wants an answer first; no bout may start behind it. */
const challenged = (): boolean => !!document.querySelector('#challenge-overlay:not([hidden])');

/** A pause this long (ms) since the last blow means a player has stopped mashing. */
const CALM = 1000;
let lastBlow = -Infinity;

/**
 * Fight buttons still being mashed as a bout ends must not skip its result: the win card takes
 * only Start or its own buttons, and a loss waits until the mashing stops.
 */
function act(a: Action): void {
  if (challenged()) return;
  const now = performance.now();
  const calm = now - lastBlow > CALM;
  if (a !== 'start') {
    lastBlow = now;
    if (G.scene === 'win' || (G.scene === 'lose' && !calm)) return;
  }
  press(a);
}

const canPause = (): boolean => G.scene === 'intro' || G.scene === 'fight';

/** Pause or resume. Releases every held input so nothing is stuck when play resumes. */
export function setPaused(p: boolean): void {
  if (p && !canPause()) return;
  if (G.paused === p) return;
  G.paused = p;
  tracker.clear();
  syncHeld();
}
export const togglePause = (): void => setPaused(!G.paused);

const isFormField = (t: EventTarget | null): boolean =>
  t instanceof HTMLElement && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA');
const isButton = (t: EventTarget | null): boolean => t instanceof HTMLButtonElement;

const normKey = (e: KeyboardEvent): string => (e.key.length === 1 ? e.key.toLowerCase() : e.key);

/** Phones and tablets: no hover and a coarse pointer. They get the full-screen play view. */
export const isTouchUI = (): boolean =>
  typeof matchMedia !== 'undefined' && matchMedia('(hover: none) and (pointer: coarse)').matches;

let padEl: HTMLElement | null = null;
export const isFull = (): boolean => padEl?.hasAttribute('data-full') ?? false;

/**
 * The full-screen play view: the game covers the viewport and the controls appear. It's a CSS
 * view (data-full), so it works on iPhone, which has no Fullscreen API for pages; where the API
 * exists we also ask for real full screen to hide the browser bars.
 */
export function setFull(on: boolean): void {
  if (!padEl || isFull() === on) return;
  padEl.toggleAttribute('data-full', on);
  padEl
    .querySelector('[data-sys="full"]')
    ?.setAttribute('aria-label', on ? 'Exit full screen' : 'Play full screen');
  if (on && document.fullscreenEnabled && !document.fullscreenElement) {
    padEl.requestFullscreen().then(
      // Not every browser can lock orientation; landscape is just nicer, not required.
      () =>
        (screen.orientation as { lock?: (o: string) => Promise<void> })
          .lock?.('landscape')
          .catch(() => {}),
      () => {},
    );
  }
  if (!on) {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    setPaused(true); // back on the page with no controls: hold the bout until they return
  }
}

export function initInput(canvas: HTMLCanvasElement, pad: HTMLElement): void {
  // Light the matching on-screen buttons while a key is down, so the shell doubles as a key guide.
  const light = (a: Action | undefined, on: boolean): void => {
    if (a) pad.querySelectorAll(`[data-a="${a}"]`).forEach((b) => b.classList.toggle('on', on));
  };

  addEventListener('keydown', (e) => {
    if (isFormField(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
    const key = normKey(e);
    if (key === 'Escape' || key === 'p') {
      e.preventDefault();
      if (!e.repeat) togglePause();
      return;
    }
    // Let a focused button keep its own Space/Enter behaviour (keyboard accessibility).
    if (isButton(e.target) && (key === ' ' || key === 'Enter')) return;
    const a = KEYS[key];
    if (!a) return;
    e.preventDefault();
    if (e.repeat) return;
    if (G.paused) return;
    ac();
    light(a, true);
    if (a === 'blk') {
      tracker.press('k:' + key, 'blk');
      syncHeld();
    }
    act(a);
  });

  addEventListener('keyup', (e) => {
    const key = normKey(e);
    light(KEYS[key], false);
    tracker.release('k:' + key);
    syncHeld();
  });

  // Losing focus or hiding the tab pauses a live bout and releases everything.
  const away = (): void => {
    tracker.clear();
    syncHeld();
    pad.querySelectorAll('.on').forEach((b) => b.classList.remove('on'));
    setPaused(true);
  };
  addEventListener('blur', away);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) away();
  });

  // iPhones only let sound start as a finger lifts, not as it lands.
  ['pointerup', 'touchend'].forEach((ev) => addEventListener(ev, () => ac(), { passive: true }));

  canvas.addEventListener('pointerdown', () => {
    ac();
    // On a phone the controls only exist in full screen, so tapping the game goes there first.
    if (isTouchUI() && !isFull()) setFull(true);
    if (G.paused) setPaused(false);
    else if (G.scene === 'title' || G.scene === 'win' || G.scene === 'lose') act('start');
  });

  // Start: pause/resume a live bout, otherwise start (same as Enter).
  const start = pad.querySelector<HTMLButtonElement>('[data-sys="start"]');
  start?.addEventListener('click', (e) => {
    ac();
    if (canPause()) togglePause();
    else act('start');
    if (e.detail > 0) start.blur();
  });

  padEl = pad;
  const full = pad.querySelector<HTMLButtonElement>('[data-sys="full"]');
  full?.addEventListener('click', () => {
    ac();
    setFull(!isFull());
  });
  // Leaving the browser's full screen (back gesture, Esc) also leaves our full-screen view.
  document.addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement && isFull()) setFull(false);
  });

  // Each button gets its own hold source, so fingers and keys never release each other's block.
  pad.querySelectorAll<HTMLButtonElement>('button[data-a]').forEach((b, i) => {
    const a = b.dataset.a as Action;
    const src = 'p:' + i;
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      try {
        b.setPointerCapture(e.pointerId);
      } catch {
        /* pointer capture is optional */
      }
      if (G.paused) return;
      ac();
      if (!isReducedMotion()) navigator.vibrate?.(8);
      b.classList.add('on');
      if (a === 'blk') {
        tracker.press(src, 'blk');
        syncHeld();
      }
      act(a);
    });
    const up = (): void => {
      b.classList.remove('on');
      tracker.release(src);
      syncHeld();
    };
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((ev) =>
      b.addEventListener(ev, up),
    );
    b.addEventListener('contextmenu', (e) => e.preventDefault());
  });
}
