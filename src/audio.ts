import { Engine } from './audio-engine';
import { SFX } from './audio-kit';
import type { SfxId } from './audio-kit';
import type { AudioScene } from './audio-scene';
import { SoundStore } from './audio-store';
import { settings } from './settings';

export type { AudioScene } from './audio-scene';

// All sounds are synthesised in code. Everything is a safe no-op until the browser allows audio
// (first user gesture) and in headless tests, where there is no AudioContext.
let AC: AudioContext | null = null;
let store: SoundStore | null = null;
let engine: Engine | null = null;
let askedAt = -Infinity;
/** Something in the sound code broke on this browser: play on in silence. */
let broken = false;

function guard(run: () => void): void {
  if (broken) return;
  try {
    run();
  } catch (e) {
    broken = true;
    console.warn('Sound switched off', e);
    void AC?.suspend().catch(() => {});
  }
}

const hidden = (): boolean => typeof document !== 'undefined' && document.hidden;

/** A hidden page stops the audio clock itself, so nothing piles up to burst out on return. */
function onVisibility(): void {
  if (!AC) return;
  if (hidden()) void AC.suspend().catch(() => {});
  else wake();
}

function wake(): void {
  // Phones also use an "interrupted" state, after a call for example.
  if (!AC || broken || AC.state === 'running' || hidden()) return;
  askedAt = performance.now();
  void AC.resume().catch(() => {});
}

/** Unlock or wake the sound. Call from user gestures. */
export function ac(): AudioContext | null {
  if (!AC && typeof window !== 'undefined') {
    try {
      const Ctor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (Ctor) {
        AC = new Ctor();
        engine = new Engine(AC, (store ??= new SoundStore()));
        document.addEventListener('visibilitychange', onVisibility);
      }
    } catch {
      /* audio unavailable */
    }
  }
  guard(() => engine?.setMuted(settings.muted));
  wake();
  return AC;
}

/** Called once per frame, before or after audio is unlocked. */
export function updateAudio(scene: AudioScene, dt: number): void {
  guard(() => run(scene, dt));
}

function run(scene: AudioScene, dt: number): void {
  if (!store) {
    // Get the sounds ready while the title is showing, before the first tap allows any.
    store = new SoundStore();
    store.prepare();
  }
  if (!engine || !AC) return;
  engine.setMuted(settings.muted);
  if (AC.state === 'running' && !hidden()) engine.update(scene, dt);
}

function play(id: SfxId): void {
  if (!engine || !AC || settings.muted || hidden()) return;
  // The gesture that unlocks sound may sound at once, but a locked page must not store up noise.
  if (AC.state !== 'running' && performance.now() - askedAt > 250) return;
  guard(() => engine?.play(id));
}

/** One function per sound, by name: `sfx.punch()`. */
export const sfx = Object.fromEntries(
  (Object.keys(SFX) as SfxId[]).map((id) => [id, () => play(id)]),
) as Record<SfxId, () => void>;
