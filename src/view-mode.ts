/** The player's own choice of view, kept apart from the other settings so main.ts can read it first. */
const KEY = 'kk:v1:view';

/** '2d' when the player asked for the flat view, otherwise null: try 3D and fall back by itself. */
export function savedView(): '2d' | null {
  try {
    return localStorage.getItem(KEY) === '2d' ? '2d' : null;
  } catch {
    return null; // storage unavailable
  }
}

/** Returns false when the browser won't store the choice. */
export function saveView(view: '2d' | '3d'): boolean {
  try {
    if (view === '2d') localStorage.setItem(KEY, '2d');
    else localStorage.removeItem(KEY);
    return true;
  } catch {
    return false;
  }
}
