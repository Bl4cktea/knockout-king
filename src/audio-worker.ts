import { ALL_SOUNDS, draw } from './audio-kit';

// Draws every sound off the main thread, so the game never stutters while they are made.
const post = postMessage as (message: unknown, transfer?: Transferable[]) => void;
for (const [id, take] of ALL_SOUNDS) {
  const data = draw(id, take);
  post({ key: id + take, data }, [data.buffer]);
}
post('done');
