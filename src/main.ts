import '@fontsource/press-start-2p/latin-400.css';
import '@fontsource/space-grotesk/latin-400.css';
import '@fontsource/space-grotesk/latin-500.css';
import './style.css';
import './util/round-rect';
import { updateAudio } from './audio';
import { FEEDBACK_EMAIL, FONT, H, STEP, W } from './config';
import { initInput, setPaused } from './input';
import { render } from './render';
import { buildBackground } from './render/background';
import { loadSettings } from './settings';
import type { View3D } from './render3d';
import { measureScreen } from './render3d/overlay-screen';
import { press } from './sim/combat';
import { step } from './sim/step';
import { G, O, P, looks } from './sim/state';
import { initUI } from './ui';
import { savedView } from './view-mode';

loadSettings();

const cv = document.getElementById('c') as HTMLCanvasElement;
const ctx = cv.getContext('2d');
if (!ctx) throw new Error('Canvas 2D is not available');

const fb = document.getElementById('feedback') as HTMLAnchorElement | null;
if (fb && FEEDBACK_EMAIL) {
  fb.href = `mailto:${FEEDBACK_EMAIL}?subject=Knockout%20King%20beta%20feedback`;
  fb.hidden = false;
}

const sync = initUI();
initInput(cv, document.getElementById('pad') as HTMLElement);

try {
  void document.fonts.load('10px ' + FONT);
} catch {
  /* the fallback font is used until the pixel font is ready */
}

// Keep the backing store matched to the on-screen size and device pixel ratio.
let scale = 1;
let ox = 0;
let bg: HTMLCanvasElement | null = null;
let needFit = true;

// The 3D view loads after the page is playable, on its own canvas under the 2D one. If it can't
// start, breaks or crawls, the 2D view simply carries on. ?view=2d or ?view=3d forces a choice.
const glCanvas = document.getElementById('gl') as HTMLCanvasElement;
const forced = new URLSearchParams(location.search).get('view') ?? savedView();
let view: View3D | null = null;
let show3D = false;
/** Set once the 3D code has arrived. Building the scene waits for a moment without a bout. */
let build3D: (() => Promise<View3D | null>) | null = null;
if (forced !== '2d') {
  import('./render3d').then(({ create3D }) => {
    build3D = () => create3D(glCanvas);
  }, drop3D);
}

function drop3D(reason: unknown): void {
  console.warn('Switching to the 2D view', reason);
  const old = view;
  view = null;
  // The wardrobe's View setting says so too.
  document.documentElement.toggleAttribute('data-no3d', true);
  try {
    old?.dispose();
  } catch {
    /* already broken; there is nothing more to free */
  }
}

/** Run part of the 3D view. If it fails, the bout carries on in 2D. */
function try3D<T>(run: (v: View3D) => T): T | undefined {
  if (!view) return undefined;
  try {
    return run(view);
  } catch (e) {
    drop3D(e);
    return undefined;
  }
}

let was = G.scene;
/** Pick the view for this frame. A bout never changes look halfway unless 3D stops working. */
function choose3D(): boolean {
  const busy = G.scene === 'intro' || G.scene === 'fight';
  // On a slow device the change waits for the next entrance, so nobody loses their celebration.
  const fresh = G.scene === 'title' || (G.scene === 'intro' && was !== 'intro');
  was = G.scene;
  if (view?.tooSlow && fresh && forced !== '3d') drop3D('too slow on this device');
  if (build3D && !busy) {
    const build = build3D;
    build3D = null;
    build().then((v) => {
      view = v;
      if (!v) drop3D('no WebGL here');
      needFit = true;
    }, drop3D);
  }
  const want = !!view && !view.lost && (show3D || !busy);
  if (want !== show3D) {
    show3D = want;
    needFit = true;
    cv.parentElement?.toggleAttribute('data-3d', want);
  }
  return want;
}

function fit(): void {
  needFit = false;
  // Sharp on high-DPI screens, but capped so fill cost stays reasonable on phones.
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  const box = cv.getBoundingClientRect();
  // Measured in 2D too, so the 3D overlay has its layout ready whenever that view takes over.
  measureScreen(cv, document.querySelectorAll('.hh-full, .hh-dpad, .hh-face'));
  let pw: number;
  let ph: number;
  if (show3D) {
    // The 3D view fills any shape; its overlay lays itself out from the measured box.
    const d = Math.min(
      dpr,
      Math.sqrt((view?.hudPixels ?? 1.4e6) / Math.max(1, box.width * box.height)),
    );
    pw = Math.max(1, Math.round(box.width * d));
    ph = Math.max(1, Math.round(box.height * d));
  } else if (box.height > 0 && box.width / box.height > W / H + 0.01) {
    // Full-screen phone landscape makes the box wider than 4:3: keep the ring 4:3 and centred.
    ph = Math.max(1, Math.min(960, Math.round(box.height * dpr)));
    pw = Math.round((box.width * ph) / box.height);
  } else {
    pw = Math.max(1, Math.min(1280, Math.round(box.width * dpr)));
    ph = Math.round((pw * H) / W);
  }
  try3D((v) => v.resize(box.width, box.height));
  if (pw === cv.width && ph === cv.height && (bg || show3D)) return;
  cv.width = pw;
  cv.height = ph;
  scale = Math.min(pw / W, ph / H);
  ox = Math.round((pw - W * scale) / 2);
  bg = show3D ? null : buildBackground(scale); // the 3D view has no use for it
}
new ResizeObserver(() => (needFit = true)).observe(cv);
addEventListener('resize', () => (needFit = true));
// The full-screen button moves aside for a result card, and back again for the scoreboard.
const cards = new MutationObserver(() => (needFit = true));
for (const id of ['victory-overlay', 'defeat-overlay', 'challenge-overlay']) {
  const card = document.getElementById(id);
  if (card) cards.observe(card, { attributeFilter: ['hidden'] });
}

// Fixed-timestep simulation: identical behaviour on 60, 120 or 144 Hz screens.
let last = performance.now();
let acc = 0;
function frame(now: number): void {
  requestAnimationFrame(frame); // first, so an error costs one frame and not the game
  const raw = (now - last) / 1000;
  const dt = Math.min(raw, 0.1);
  last = now;
  const in3D = choose3D();
  const rate = in3D && !G.paused ? (try3D((v) => v.rate(dt)) ?? 1) : 1;
  if (!G.paused) {
    // Slow motion takes the same number of smaller steps, so it stays smooth.
    const h = STEP * rate;
    acc += dt;
    let n = 0;
    while (acc >= STEP && n < 30) {
      step(h);
      if (in3D) try3D((v) => v.afterStep());
      acc -= STEP;
      n++;
    }
    if (n === 30) acc = 0;
  }
  updateAudio(
    {
      scene: G.scene,
      paused: G.paused,
      rivalId: G.selectedFighter.id,
      rivalDown: O.st === 'down',
      playerDown: G.playerDown,
      counter: P.counterWin > 0,
      tension: 1 - Math.max(0, Math.min(P.hp / 100, O.hp / O.maxhp)),
      danger: Math.max(0, Math.min(1, 1 - P.hp / 100)),
      rate,
    },
    dt,
  );
  if (needFit || view?.refit) fit();
  if (in3D && view) {
    try3D((v) => v.render(ctx as CanvasRenderingContext2D, raw, now / 1000, scale, ox));
  } else if (bg) render(ctx as CanvasRenderingContext2D, bg, scale, ox);
  sync();
}
requestAnimationFrame(frame);

// Handy for poking at the game from the dev console; stripped from production builds.
if (import.meta.env.DEV) {
  Object.assign(window, { __kk: { G, P, O, looks, press, setPaused, step, view: () => view } });
}
