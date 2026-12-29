// THROWAWAY SPIKE: the real fight rules from src/sim, drawn in 3D.
import '@fontsource/press-start-2p/latin-400.css';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { ac } from '../../src/audio';
import { STEP } from '../../src/config';
import { GABBY } from '../../src/fighters/champ';
import { oppExpr, playerExpr } from '../../src/render/expr';
import { bigText, drawStar } from '../../src/render/gfx';
import { drawBanner, drawHUD, drawOverlays } from '../../src/render/hud';
import { isReducedMotion } from '../../src/settings';
import { press } from '../../src/sim/combat';
import { newFight, selectFighter } from '../../src/sim/flow';
import { particleAlpha, parts } from '../../src/sim/fx';
import { isBlocking } from '../../src/sim/geometry';
import { G, O, OG, OH, P, held, looks } from '../../src/sim/state';
import type { Action } from '../../src/sim/state';
import { step } from '../../src/sim/step';
import { buildArena } from './arena';
import { Boxer, HEAD_Y, glowSprite, part, toon } from './boxer';

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const V = (x = 0, y = 0, z = 0): THREE.Vector3 => new THREE.Vector3(x, y, z);
const clamp = THREE.MathUtils.clamp;
const calm = isReducedMotion();
const coarse = matchMedia('(pointer: coarse)').matches;

selectFighter(GABBY);

const gl = new THREE.WebGLRenderer({ canvas: $<HTMLCanvasElement>('gl'), antialias: true });
gl.shadowMap.enabled = true;
gl.setPixelRatio(Math.min(devicePixelRatio, coarse ? 1.5 : 2));
const scene = new THREE.Scene();
scene.background = new THREE.Color('#070919');
scene.fog = new THREE.Fog('#070919', 12, 32);
const cam = new THREE.PerspectiveCamera(45, 1, 0.1, 80);
const arena = buildArena(scene);

const opp = new Boxer(looks.opp);
const you = new Boxer(looks.player);
const YOU_Z = 3;
you.root.rotation.y = Math.PI;
you.root.scale.setScalar(0.66);
scene.add(opp.root, you.root);

// impact effects
const flash = glowSprite('#fff3c0');
const ring = new THREE.Mesh(
  new THREE.RingGeometry(0.8, 1, 40),
  new THREE.MeshBasicMaterial({ color: '#ffd23f', transparent: true, depthWrite: false }),
);
scene.add(flash, ring);
const guard = part(new THREE.TorusGeometry(0.14, 0.06, 10, 16, Math.PI), toon('#7dff9b'), scene);
guard.visible = false;
const guardV = V();
let impact = 0;
let impactBig = false;

const orbit = new OrbitControls(cam, gl.domElement);
orbit.enabled = false;
orbit.minDistance = 2;
orbit.maxDistance = 9;
orbit.maxPolarAngle = 1.6;

const hud = $<HTMLCanvasElement>('hud');
const h2 = hud.getContext('2d') as CanvasRenderingContext2D;
let hs = 1;
function fit(): void {
  const [w, h] = [innerWidth, innerHeight];
  gl.setSize(w, h, false);
  cam.aspect = w / h;
  cam.fov = w / h < 1 ? 62 : 45;
  cam.updateProjectionMatrix();
  const d = Math.min(devicePixelRatio, 2);
  hud.width = w * d;
  hud.height = h * d;
  hs = Math.min(hud.width / 640, hud.height / 480);
}
addEventListener('resize', fit);
fit();

/* ---------------- poses ---------------- */
function poseOpp(): void {
  const t = G.time;
  const dr = clamp(O.downY / 330, 0, 1);
  opp.root.rotation.x = -dr * 1.52;
  opp.root.position.set(OH.ox * 0.004, dr * 0.45 + Math.abs(Math.sin(t * 3.6)) * 0.03, 0);
  const hit = O.hitT / 0.22;
  opp.torso.rotation.set(0, OH.ox * 0.008, -OH.rot * 0.4);
  opp.head.position.set(OH.ox * 0.007, HEAD_Y - OH.oy * 0.01, 0.1 - hit * 0.25);
  opp.head.rotation.set(-hit * 0.25, -O.knock * 0.022 * hit + OH.ox * 0.006, -OH.rot);
  const sq = 1 + 0.12 * hit;
  opp.head.scale.set(sq, 2 - sq, 1);
  (['L', 'R'] as const).forEach((k, i) => {
    const g = OG[k];
    const reach = Math.max(0, g.s - 1);
    opp.hand(
      i as 0 | 1,
      V(g.x * 0.0115, HEAD_Y - g.y * 0.01, 0.82 + reach * 1.0),
      1 + reach * 0.22,
      g.glow,
    );
  });
  opp.face(oppExpr(), t, 1 - O.hp / O.maxhp, clamp(O.flash * 5, 0, 0.7));
}

const tmp = V();
function poseYou(): void {
  const t = G.time;
  const x = P.x * 0.0165;
  you.root.position.set(x, -P.fall * 0.9, YOU_Z);
  you.root.rotation.z = P.x * 0.0035 + P.fall * 0.8;
  you.head.rotation.set(P.flash > 0 ? -0.35 : 0, 0, 0);
  const e = P.punch ? Math.sin(Math.PI * clamp(P.punch.t / 0.26, 0, 1)) : 0;
  you.torso.rotation.y = P.punch ? P.punch.hand * e * 0.5 : 0;
  you.root.updateMatrixWorld(true);
  for (const hand of [-1, 1] as const) {
    // He faces away from us, so his local left/right are mirrored on screen.
    const sx = -hand;
    const bob = Math.sin(t * 5 + hand) * 0.04;
    const p = isBlocking() ? V(sx * 0.33, 3.15, 0.85) : V(sx * 0.72, 2.75 + bob, 0.8);
    let size = 1.1;
    if (P.punch?.hand === hand) {
      opp.head.getWorldPosition(tmp);
      tmp.add(V(hand * 0.25, -0.15, 0.85));
      you.torso.worldToLocal(tmp);
      p.lerp(tmp, e);
      size = P.punch.big ? 1.1 + e * 0.9 : 1.1 + e * 0.25;
    }
    const glow = P.punch?.big && P.punch.hand === hand ? e : P.counterWin > 0 ? 0.5 : 0;
    you.hand(hand < 0 ? 1 : 0, p, size, glow);
  }
  you.face(playerExpr(), t, 1 - P.hp / 100, 0);
}

/* ---------------- camera and time ---------------- */
const camAt = V(4, 3.4, 6);
const look = V(0, 2.4, 1);
let slow = 0; // real seconds of slow motion left
let slowRate = 1;
let koT = -1;
let hype = 0;
const prev = { st: O.st, big: false, counter: 0, flash: 0 };

function watchEvents(): void {
  if (O.st === 'down' && prev.st !== 'down') {
    slow = 1.7;
    slowRate = 0.16;
    koT = 0;
    guard.visible = true;
    opp.head.getWorldPosition(guard.position);
    guard.position.z += 0.7;
    guardV.set(2.2, 4.2, 0.6);
  }
  const big = !!P.punch?.big;
  if (big && !prev.big && O.st !== 'down') {
    slow = 0.35;
    slowRate = 0.35;
  }
  if (P.counterWin > prev.counter + 0.5) {
    slow = 0.4;
    slowRate = 0.35;
  }
  if (O.flash > prev.flash) {
    impact = 1;
    impactBig = big;
    opp.head.getWorldPosition(flash.position);
    flash.position.z += 0.85;
    ring.position.copy(flash.position);
  }
  if (O.st !== 'down' && G.scene !== 'win') koT = -1;
  prev.st = O.st;
  prev.big = big;
  prev.counter = P.counterWin;
  prev.flash = O.flash;
}

function moveCamera(dt: number, now: number): void {
  const pos = V();
  const at = V();
  let k = 6;
  const tall = cam.aspect < 1;
  if (koT >= 0) {
    koT += dt;
    const a = 0.8 + (calm ? 0 : Math.min(koT, 7) * 0.12);
    const r = 5.2;
    pos.set(Math.sin(a) * r, 1.5 + Math.min(koT, 3) * 0.75, -1.2 + Math.cos(a) * r);
    at.set(0, 1.9 - Math.min(koT, 1.6) * 0.75, -1.4);
    k = 5;
  } else if (G.scene === 'title') {
    const a = calm ? 0.7 : now * 0.22;
    pos.set(Math.sin(a) * 6.2, 3, 1.4 + Math.cos(a) * 6.2);
    at.set(0, 2.75, 1.3);
    k = 3;
  } else {
    const x = P.x * 0.0165;
    pos.set(x * 0.35, tall ? 5.3 : 4.55, tall ? 9.4 : 7.7);
    at.set(x * 0.12, 2.35, 0);
    if (P.punch?.big && !calm) pos.lerp(at, 0.2);
    else if (P.counterWin > 0 && !calm) pos.lerp(at, 0.06);
    if (G.playerDown) pos.y -= 1.2;
    k = G.scene === 'intro' ? 3 : 9;
  }
  const f = 1 - Math.exp(-k * dt);
  camAt.lerp(pos, f);
  look.lerp(at, f);
  cam.position.copy(camAt);
  if (G.shake > 0) {
    const s = G.shake * (calm ? 0.0015 : 0.008);
    cam.position.add(V((Math.random() - 0.5) * s, (Math.random() - 0.5) * s, 0));
  }
  cam.lookAt(look);
}

/* ---------------- 2D overlay: reuses the game's HUD ---------------- */
const pv = V();
function toHud(lx: number, ly: number): [number, number] {
  pv.set((lx - 320) * 0.01, HEAD_Y - (ly - 172) * 0.01, 0.9).project(cam);
  return [((pv.x + 1) / 2) * hud.width, ((1 - pv.y) / 2) * hud.height];
}
function drawOverlay(): void {
  h2.setTransform(1, 0, 0, 1, 0, 0);
  h2.clearRect(0, 0, hud.width, hud.height);
  if (freeCam) return;
  for (const p of parts) {
    const [x, y] = toHud(p.x, p.y);
    h2.setTransform(hs, 0, 0, hs, x, y);
    h2.globalAlpha = particleAlpha(p);
    if (p.k === 's' && koT >= 0) continue;
    if (p.k === 's') drawStar(h2, 0, 0, p.size, p.color);
    else if (p.k === 't') bigText(h2, p.text ?? '', 0, 0, p.size, p.color);
    else {
      h2.fillStyle = p.color;
      h2.beginPath();
      h2.arc(0, 0, p.size * 0.35, 0, 7);
      h2.fill();
    }
  }
  h2.globalAlpha = 1;
  h2.setTransform(1, 0, 0, 1, 0, 0);
  if (P.flash > 0) {
    h2.fillStyle = `rgba(255,0,0,${(calm ? 0.07 : 0.28) * (P.flash / 0.45)})`;
    h2.fillRect(0, 0, hud.width, hud.height);
  }
  const ox = (hud.width - 640 * hs) / 2;
  const oy = (hud.height - 480 * hs) / 2;
  if (G.scene === 'title') {
    h2.setTransform(hs, 0, 0, hs, ox, 0);
    bigText(h2, 'KNOCKOUT KING', 320, 46, 34, '#ffd23f');
    bigText(h2, '3D TEST  ·  VS GLASS GABBY', 320, 82, 11, '#ffffff');
    h2.setTransform(hs, 0, 0, hs, ox, hud.height - 480 * hs);
    const keys = coarse
      ? 'TAP TO FIGHT'
      : 'ENTER: FIGHT   ARROWS: DODGE, BLOCK   Z X: PUNCH   SPACE: STAR';
    bigText(h2, keys, 320, coarse ? 240 : 408, coarse ? 14 : 8, '#ffffff');
    return;
  }
  h2.fillStyle = 'rgba(0,0,0,.68)';
  h2.fillRect(0, 0, ox, 56 * hs);
  h2.fillRect(hud.width - ox, 0, ox, 56 * hs);
  h2.setTransform(hs, 0, 0, hs, ox, 0);
  drawHUD(h2);
  if (O.st === 'tele') {
    const lx = O.atk === 'L' ? 130 : O.atk === 'R' ? 510 : 440;
    const [x, y] = toHud(lx, O.atk === 'S' ? 110 : 190);
    h2.setTransform(hs, 0, 0, hs, x, y);
    bigText(h2, '!', 0, 0, 44, O.timer <= 0.22 ? '#7dff9b' : '#ffd23f');
  }
  h2.setTransform(hs, 0, 0, hs, ox, oy);
  drawBanner(h2);
  if (G.scene !== 'win' || koT > 4.2) drawOverlays(h2);
}

/* ---------------- input ---------------- */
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
let freeCam = false;
const act = (a: Action): void => {
  if (freeCam) return;
  ac();
  if (a === 'blk') held.blk = true;
  press(a);
};
addEventListener('keydown', (e) => {
  const a = KEYS[e.key.length === 1 ? e.key.toLowerCase() : e.key];
  if (!a || (e.target instanceof HTMLButtonElement && (e.key === ' ' || e.key === 'Enter'))) return;
  e.preventDefault();
  if (!e.repeat) act(a);
});
addEventListener('keyup', (e) => {
  if (KEYS[e.key.length === 1 ? e.key.toLowerCase() : e.key] === 'blk') held.blk = false;
});
addEventListener('blur', () => (held.blk = false));
document.querySelectorAll<HTMLButtonElement>('#pad button').forEach((b) => {
  const a = b.dataset.a as Action;
  b.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    act(a);
  });
  for (const ev of ['pointerup', 'pointercancel', 'pointerleave'])
    b.addEventListener(ev, () => a === 'blk' && (held.blk = false));
});
gl.domElement.addEventListener('pointerdown', () => {
  if (G.scene !== 'fight' && G.scene !== 'intro') act('start');
});
const setFree = (on: boolean): void => {
  freeCam = on;
  orbit.enabled = on;
  $('look').setAttribute('aria-pressed', String(on));
  $('look').textContent = on ? 'Back to fight' : 'Look around';
  if (on) orbit.target.copy(look);
};
$('look').addEventListener('click', () => {
  setFree(!freeCam);
  $('look').blur();
});
function demoKO(): void {
  setFree(false);
  newFight(GABBY);
  G.scene = 'fight';
  G.banner = null;
  O.downs = 1;
  O.hp = 18;
  O.st = 'stunned';
  O.timer = 2;
  setTimeout(() => {
    P.stars = 1;
    P.punchCd = 0;
    press('star');
  }, 900);
}
$('ko').addEventListener('click', () => {
  ac();
  demoKO();
  $('ko').blur();
});

/* ---------------- loop ---------------- */
let last = performance.now();
let acc = 0;
let frames = 0;
let fpsT = last;
function frame(now: number): void {
  const dt = Math.min((now - last) / 1000, 0.1);
  last = now;
  frames++;
  if (now - fpsT > 1000) {
    $('fps').textContent = Math.round((frames * 1000) / (now - fpsT)) + ' fps';
    frames = 0;
    fpsT = now;
  }
  slow = Math.max(0, slow - dt);
  const rate = freeCam ? 0 : slow > 0 ? slowRate : 1;
  acc += dt * rate;
  while (acc >= STEP) {
    step(STEP);
    acc -= STEP;
    watchEvents();
  }
  poseOpp();
  poseYou();
  hype += ((koT >= 0 || G.scene === 'win' ? 1 : P.counterWin > 0 ? 0.4 : 0) - hype) * dt * 4;
  arena.tick(now / 1000, calm ? hype * 0.3 : hype, G.shake);

  impact = Math.max(0, impact - dt * (impactBig ? 2.2 : 5));
  flash.visible = ring.visible = impact > 0;
  flash.scale.setScalar((impactBig ? 5 : 2) * impact);
  flash.material.opacity = impact * (calm ? 0.3 : 0.9);
  ring.scale.setScalar((1 - impact) * (impactBig ? 3.4 : 1.2));
  ring.material.opacity = impact;
  ring.quaternion.copy(cam.quaternion);
  if (guard.visible) {
    const d = dt * (slow > 0 ? 0.35 : 1);
    guardV.y -= 7 * d;
    guard.position.addScaledVector(guardV, d);
    guard.rotation.x += d * 9;
    guard.rotation.z += d * 7;
    if (guard.position.y < 0.1) {
      guard.position.y = 0.1;
      guardV.multiplyScalar(0.4);
      guardV.y = Math.abs(guardV.y);
    }
    if (koT < 0) guard.visible = false;
  }
  if (freeCam) orbit.update();
  else moveCamera(dt, now / 1000);
  arena.frontRopes.visible = cam.position.z < 6;
  gl.render(scene, cam);
  drawOverlay();
  requestAnimationFrame(frame);
}
void document.fonts.load('10px "Press Start 2P"');
requestAnimationFrame(frame);
Object.assign(window, { __kk: { G, P, O, press, newFight, demoKO, setFree, cam, orbit, gl } });
