import { draw } from './audio-kit';
import type { SoundId } from './audio-kit';

type Data = Float32Array<ArrayBuffer>;

/** The drawn sounds. A worker fills it in advance; anything still missing is drawn on demand. */
export class SoundStore {
  /** False while the worker is busy: long sounds should wait instead of being drawn twice. */
  ready = true;
  private data = new Map<string, Data>();

  get(id: SoundId, take: number): Data {
    return this.data.get(id + take) ?? draw(id, take);
  }

  /** Start drawing in the background, where the browser can. */
  prepare(): void {
    if (typeof Worker === 'undefined') return;
    try {
      const w = new Worker(new URL('./audio-worker.ts', import.meta.url), { type: 'module' });
      const finish = (): void => {
        this.ready = true;
        w.terminate();
      };
      this.ready = false;
      w.onerror = finish;
      w.onmessage = (e: MessageEvent<{ key: string; data: Data } | 'done'>) => {
        if (e.data === 'done') finish();
        else this.data.set(e.data.key, e.data.data);
      };
    } catch {
      this.ready = true;
    }
  }
}
