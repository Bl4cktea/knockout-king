import * as THREE from 'three';
import type { Look } from '../fighters/types';
import { Boxer } from './boxer';

/** Size of the wardrobe picture in CSS pixels. */
const W = 220;
const H = 320;
/** Give the picture's memory back once the wardrobe has been left alone for this long. */
const IDLE_MS = 15000;

interface Studio {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  cam: THREE.PerspectiveCamera;
}
let studio: Studio | null | undefined;
/** The boxer in the last picture. Kept so its compiled shaders are ready for the next one. */
let shown: Boxer | null = null;
let timer = 0;
/** What each canvas last had drawn on it, so asking twice costs nothing. */
const drawn = new WeakMap<HTMLCanvasElement, string>();

/** One small renderer for the whole visit: browsers allow only a few graphics contexts. */
function open(): Studio | null {
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('webgl2', { alpha: true, antialias: true });
  if (!context) return null;
  const renderer = new THREE.WebGLRenderer({ canvas, context });
  renderer.setClearColor(0, 0);
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight('#c3ceff', '#3a2a55', 1.9));
  const key = new THREE.DirectionalLight('#fff1d0', 2.6);
  key.position.set(3.5, 6, 6.5);
  const rim = new THREE.DirectionalLight('#5fa8ff', 1.4);
  rim.position.set(-5, 5, -6);
  scene.add(key, rim);
  const cam = new THREE.PerspectiveCamera(26, W / H, 0.1, 40);
  cam.position.set(2.6, 3.2, 12);
  cam.lookAt(0, 2.38, 0);
  return { renderer, scene, cam };
}

function rest(): void {
  shown?.dispose();
  shown = null;
  studio?.renderer.setSize(1, 1, false);
}

/**
 * Draw a full-body 3D picture of a look, in guard stance, into a 2D canvas, sizing the canvas to
 * match the drawn version it replaces. `build` is a fighter id or 'player'. Returns false, leaving
 * the canvas alone, when 3D is unavailable.
 */
export function drawLook3D(canvas: HTMLCanvasElement, look: Look, build = 'player'): boolean {
  if (studio === undefined) studio = open();
  if (!studio || studio.renderer.getContext().isContextLost()) {
    drawn.delete(canvas); // the caller draws something else on it
    return false;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return false;
  const { renderer, scene, cam } = studio;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const key = `${build}|${dpr}|${JSON.stringify(look)}`;
  if (drawn.get(canvas) === key && canvas.width === W * dpr && canvas.height === H * dpr)
    return true;
  const boxer = new Boxer(look, build);
  boxer.face('idle', 1, 0, 0);
  scene.add(boxer.root);
  shown?.root.removeFromParent();
  renderer.setSize(W * dpr, H * dpr, false);
  renderer.render(scene, cam);
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  // Copied at once, before the browser clears the 3D canvas.
  ctx.drawImage(renderer.domElement, 0, 0);
  shown?.dispose();
  shown = boxer;
  drawn.set(canvas, key);
  clearTimeout(timer);
  timer = window.setTimeout(rest, IDLE_MS);
  return true;
}
