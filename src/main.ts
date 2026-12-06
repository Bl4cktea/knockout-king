import '@fontsource/press-start-2p/latin-400.css';
import '@fontsource/space-grotesk/latin-400.css';
import '@fontsource/space-grotesk/latin-500.css';
import './style.css';
import { FEEDBACK_EMAIL, FONT, H, STEP, W } from './config';
import { initInput, setPaused } from './input';
import { render } from './render';
import { buildBackground } from './render/background';
import { loadSettings } from './settings';
import { press } from './sim/combat';
import { step } from './sim/step';
import { G, O, P, looks } from './sim/state';
import { initUI } from './ui';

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
function fit(): void {
  needFit = false;
  // Sharp on high-DPI screens, but capped so fill cost stays reasonable on phones.
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  const box = cv.getBoundingClientRect();
  // Full-screen phone landscape makes the box wider than 4:3: keep the ring 4:3 and centred.
  const wide = box.height > 0 && box.width / box.height > W / H + 0.01;
  let pw: number;
  let ph: number;
  if (wide) {
    ph = Math.max(1, Math.min(960, Math.round(box.height * dpr)));
    pw = Math.round((box.width * ph) / box.height);
  } else {
    pw = Math.max(1, Math.min(1280, Math.round(box.width * dpr)));
    ph = Math.round((pw * H) / W);
  }
  if (pw === cv.width && ph === cv.height && bg) return;
  cv.width = pw;
  cv.height = ph;
  scale = ph / H;
  ox = Math.round((pw - W * scale) / 2);
  bg = buildBackground(scale);
}
new ResizeObserver(() => (needFit = true)).observe(cv);
addEventListener('resize', () => (needFit = true));

// Fixed-timestep simulation: identical behaviour on 60, 120 or 144 Hz screens.
let last = performance.now();
let acc = 0;
function frame(now: number): void {
  const dt = Math.min((now - last) / 1000, 0.1);
  last = now;
  if (!G.paused) {
    acc += dt;
    let n = 0;
    while (acc >= STEP && n < 30) {
      step(STEP);
      acc -= STEP;
      n++;
    }
    if (n === 30) acc = 0;
  }
  if (needFit) fit();
  if (bg) render(ctx as CanvasRenderingContext2D, bg, scale, ox);
  sync();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Handy for poking at the game from the dev console; stripped from production builds.
if (import.meta.env.DEV) {
  Object.assign(window, { __kk: { G, P, O, looks, press, setPaused, step } });
}
