import { ac, sfx } from './audio';
import { EXTRA, FACE_COUNTS, randomFace } from './face/config';
import { TRUNK_COLORS } from './fighters/boxer';
import { ROSTER, getFighterById } from './fighters/champ';
import { isFull, isTouchUI, setFull, setPaused, togglePause } from './input';
import {
  cleanName,
  formatBoutTime,
  getRecord,
  isReducedMotion,
  saveSettings,
  settings,
} from './settings';
import { challengerFighter, decodeChallenger, encodeChallenger } from './share';
import { newFight, selectFighter } from './sim/flow';
import { G, looks } from './sim/state';
import { initPad } from './ui-pad';
import { renderFullPreview, renderMiniPortrait } from './ui-portrait';
import { initResults } from './ui-results';
import { pickOne } from './util/random';
import { VENUES } from './venues';
import { saveView, savedView } from './view-mode';

const el = <T extends HTMLElement>(id: string): T => {
  const e = document.getElementById(id);
  if (!e) throw new Error(`Missing #${id}`);
  return e as T;
};

const GEAR_PRESETS = [
  0,
  EXTRA.headband,
  EXTRA.shades,
  EXTRA.scar,
  EXTRA.goldTooth,
  EXTRA.eyepatch,
  EXTRA.scar | EXTRA.goldTooth,
  EXTRA.headband | EXTRA.shades,
];

const LOCK =
  '<svg class="lock" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10V7a5 5 0 0 1 10 0v3h1.5v11h-13V10zm2.5 0h5V7a2.5 2.5 0 0 0-5 0z" /></svg>';

/** Wire up the panel under the canvas. Returns a cheap per-frame sync for button state. */
export function initUI(): () => void {
  const nm = el<HTMLInputElement>('nm');
  const shuffle = el<HTMLButtonElement>('shuffle');
  const swap = el<HTMLButtonElement>('swapf');
  const pause = el<HTMLButtonElement>('pause');
  const mute = el<HTMLButtonElement>('mute');
  // Full-screen copies of the page's Pause and Sound buttons.
  const quickPause = el<HTMLButtonElement>('quick-pause');
  const quickMute = el<HTMLButtonElement>('quick-mute');
  const rm = el<HTMLInputElement>('rm');
  const freeSpar = el<HTMLInputElement>('freespar');
  const nextRival = el<HTMLButtonElement>('next-rival');
  const circuitGrid = el<HTMLElement>('circuit-grid');
  const circuitSummary = el<HTMLElement>('circuit-summary');
  const custPreview = el<HTMLCanvasElement>('cust-preview');
  const custTargetBtn = el<HTMLButtonElement>('cust-target');
  const custTargetLabel = el<HTMLElement>('cust-target-label');

  const victoryNextBtn = el<HTMLButtonElement>('victory-next');
  const victoryRematchBtn = el<HTMLButtonElement>('victory-rematch');
  const syncResults = initResults();
  const padBox = el('pad');
  const syncPad = initPad(padBox);

  let editTarget: 'opp' | 'player' = 'opp';

  const pname = el<HTMLInputElement>('pname');
  const shareBtn = el<HTMLButtonElement>('share');
  const shareMsg = el<HTMLElement>('share-msg');
  const challengeOverlay = el<HTMLElement>('challenge-overlay');
  const challengeFace = el<HTMLCanvasElement>('challenge-face');
  const challengeSub = el<HTMLElement>('challenge-sub');

  // Restore the boxer the player built last time.
  if (settings.player) {
    looks.player.face = { ...settings.player.face };
    looks.player.trunks = settings.player.trunks;
  }
  pname.value = settings.playerName;
  const savePlayer = (): void => {
    settings.player = { face: { ...looks.player.face }, trunks: looks.player.trunks };
    saveSettings();
  };

  // Initialize active fighter from saved career settings
  const initialFighter = getFighterById(settings.selectedFighterId);
  selectFighter(initialFighter);
  nm.value = settings.name;

  // A shared link (#f=...) opens a "challenges you" screen for that boxer.
  const clearHash = (): void => history.replaceState(null, '', location.pathname + location.search);
  const challenger = decodeChallenger(new URLSearchParams(location.hash.slice(1)).get('f') ?? '');
  /** Starting any bout from the page answers the challenge card. */
  const closeChallenge = (): void => {
    if (challengeOverlay.hidden) return;
    challengeOverlay.hidden = true;
    clearHash();
  };
  /** With the buttons beside or below the ring, the ring may be scrolled away as a bout starts. */
  const showRing = (): void => {
    if (!isFull())
      el('c').parentElement?.scrollIntoView({
        behavior: isReducedMotion() ? 'auto' : 'smooth',
        block: 'nearest',
      });
  };
  if (challenger) {
    const fighter = challengerFighter(challenger);
    selectFighter(fighter);
    nm.value = settings.name;
    challengeSub.textContent = `${challenger.name} wants a bout`;
    renderMiniPortrait(challengeFace, challenger.face, false, 96);
    challengeOverlay.hidden = false;
    el<HTMLButtonElement>('challenge-accept').addEventListener('click', () => {
      ac();
      closeChallenge();
      newFight(fighter);
    });
    el<HTMLButtonElement>('challenge-decline').addEventListener('click', () => {
      closeChallenge();
      selectFighter(initialFighter);
      nm.value = settings.name;
      renderCircuit();
    });
  } else if (location.hash.startsWith('#f=')) {
    clearHash(); // unreadable or tampered link: ignore it
  }

  const cards: HTMLButtonElement[] = [];

  let previewDue = false;
  const updateWardrobePreview = (): void => {
    const look = editTarget === 'opp' ? looks.opp : looks.player;
    // Full screen covers the wardrobe: draw it on the way out, not at the opening bell.
    previewDue = isFull();
    if (!previewDue)
      renderFullPreview(custPreview, look, editTarget === 'opp' ? G.selectedFighter.id : 'player');
    custTargetBtn.textContent =
      editTarget === 'opp' ? 'Edit you instead' : 'Edit the rival instead';
    custTargetLabel.textContent =
      editTarget === 'opp' ? `Editing ${settings.name}` : 'Editing your boxer';
    // Red corner for the rival, blue corner for you.
    custPreview.closest('.locker-box')?.setAttribute('data-target', editTarget);
  };

  const renderCircuit = (): void => {
    let belts = 0;
    let sRanks = 0;
    for (const f of ROSTER) {
      const r = getRecord(f.id);
      if (r.wins > 0) belts++;
      if (r.bestGrade === 'S') sRanks++;
    }
    circuitSummary.textContent = `${belts}/4 rivals beaten · ${sRanks}/4 S grades`;

    ROSTER.forEach((f, idx) => {
      let btn = cards[idx];
      if (!btn) {
        btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'fighter-card';
        btn.addEventListener('click', (e) => {
          ac();
          setPaused(false);
          closeChallenge();
          selectFighter(f);
          nm.value = settings.name;
          newFight(f);
          renderCircuit();
          showRing();
          if (e.detail > 0) btn?.blur();
        });
        btn.dataset.venue = f.id;
        cards[idx] = btn;
        // The list item wraps the button, so it is still announced as a button.
        const item = document.createElement('div');
        item.setAttribute('role', 'listitem');
        item.append(btn);
        circuitGrid.append(item);
      }

      const unlocked = settings.freeSpar || idx <= settings.unlockedIdx;
      const active = G.selectedFighter.id === f.id;
      const rec = getRecord(f.id);

      btn.disabled = !unlocked;
      btn.classList.toggle('active', active);

      if (active) btn.setAttribute('aria-current', 'true');
      else btn.removeAttribute('aria-current');

      const title = f.title?.split('·')[0]?.trim() ?? 'Contender';
      const badge = rec.bestGrade
        ? `<span class="fighter-grade earned" data-grade="${rec.bestGrade}"><span class="sr-only">Best grade </span>${rec.bestGrade}</span>`
        : `<span class="fighter-grade">${unlocked ? 'Open' : `${LOCK} Locked`}</span>`;
      const before = ROSTER[idx - 1];
      const meta = !unlocked
        ? `Beat ${before?.name ?? 'the last rival'} first`
        : rec.wins > 0
          ? `Best KO ${formatBoutTime(rec.bestTime)} · ${rec.wins} ${rec.wins === 1 ? 'win' : 'wins'}`
          : `${f.maxHp} HP · S grade under ${f.sRankTime ?? 55}s`;

      btn.innerHTML = `
        <canvas class="fighter-avatar" width="56" height="56" aria-hidden="true"></canvas>
        <span class="fighter-info">
          <span class="fighter-venue">${VENUES[f.id] ?? ''}</span>
          <span class="fighter-name">${f.name}</span>
          <span class="fighter-meta">${title}</span>
          <span class="fighter-meta">${meta}</span>
        </span>
        ${badge}
      `;
      const avatarCv = btn.querySelector<HTMLCanvasElement>('.fighter-avatar');
      if (avatarCv) {
        const faceToDraw = active ? looks.opp.face : f.look.face;
        renderMiniPortrait(avatarCv, faceToDraw, rec.wins > 0, 56, !unlocked);
      }
    });
    updateWardrobePreview();
  };

  custTargetBtn.addEventListener('click', (e) => {
    editTarget = editTarget === 'opp' ? 'player' : 'opp';
    updateWardrobePreview();
    if (e.detail > 0) custTargetBtn.blur();
  });

  document.querySelectorAll<HTMLButtonElement>('[data-part]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      ac();
      sfx.rally();
      const part = btn.dataset.part;
      const look = editTarget === 'opp' ? looks.opp : looks.player;
      const fc = look.face;
      if (part === 'trunks') {
        const idx = TRUNK_COLORS.indexOf(look.trunks);
        look.trunks = TRUNK_COLORS[(idx + 1) % TRUNK_COLORS.length] ?? '#d62839';
      } else if (part === 'extras') {
        const curIdx = GEAR_PRESETS.indexOf(fc.extras);
        fc.extras = GEAR_PRESETS[(curIdx + 1) % GEAR_PRESETS.length] ?? 0;
      } else if (part && part in FACE_COUNTS) {
        const key = part as keyof typeof FACE_COUNTS;
        fc[key] = (fc[key] + 1) % FACE_COUNTS[key];
      }
      if (editTarget === 'player') savePlayer();
      renderCircuit();
      if (e.detail > 0) btn.blur();
    });
  });

  freeSpar.checked = settings.freeSpar;
  freeSpar.addEventListener('change', () => {
    settings.freeSpar = freeSpar.checked;
    saveSettings();
    renderCircuit();
  });

  const advanceOrFight = (): void => {
    ac();
    setPaused(false);
    closeChallenge();
    const curIdx = ROSTER.findIndex((f) => f.id === G.selectedFighter.id);
    if (G.scene === 'win' && curIdx >= 0 && curIdx < ROSTER.length - 1) {
      const nextF = ROSTER[curIdx + 1];
      if (nextF && (settings.freeSpar || curIdx + 1 <= settings.unlockedIdx)) {
        selectFighter(nextF);
        nm.value = settings.name;
      }
    }
    newFight(G.selectedFighter);
    renderCircuit();
    showRing();
  };

  nextRival.addEventListener('click', (e) => {
    advanceOrFight();
    if (e.detail > 0) nextRival.blur();
  });

  victoryNextBtn.addEventListener('click', (e) => {
    advanceOrFight();
    if (e.detail > 0) victoryNextBtn.blur();
  });

  victoryRematchBtn.addEventListener('click', (e) => {
    ac();
    setPaused(false);
    newFight(G.selectedFighter);
    renderCircuit();
    if (e.detail > 0) victoryRematchBtn.blur();
  });

  el<HTMLButtonElement>('defeat-rematch').addEventListener('click', () =>
    victoryRematchBtn.click(),
  );
  el<HTMLButtonElement>('defeat-circuit').addEventListener('click', () => {
    setFull(false);
    circuitGrid.scrollIntoView({
      behavior: isReducedMotion() ? 'auto' : 'smooth',
      block: 'center',
    });
    cards
      .find((c) => !c.disabled && c.classList.contains('active'))
      ?.focus({ preventScroll: true });
  });

  // The view is picked once, while the page loads, so changing it reloads the page.
  const showing = new URLSearchParams(location.search).get('view') ?? savedView() ?? '3d';
  document.querySelectorAll<HTMLInputElement>('input[name="view"]').forEach((r) => {
    r.checked = r.value === showing;
    r.addEventListener('change', () => {
      if (!r.checked) return;
      const flat = r.value === '2d';
      const saved = saveView(flat ? '2d' : '3d');
      // ?view= in the address would win over the choice just made, so take it out.
      const url = new URL(location.href);
      url.searchParams.delete('view');
      if (flat && !saved) url.searchParams.set('view', '2d');
      if (url.href === location.href) location.reload();
      else location.replace(url);
    });
  });

  nm.addEventListener('input', () => {
    settings.name = cleanName(nm.value, G.selectedFighter.name);
    saveSettings();
    updateWardrobePreview();
  });

  shuffle.addEventListener('click', () => {
    looks.opp.face = randomFace();
    looks.player.face = randomFace();
    looks.opp.trunks = pickOne(TRUNK_COLORS);
    looks.player.trunks = pickOne(TRUNK_COLORS.filter((c) => c !== looks.opp.trunks));
    savePlayer();
    renderCircuit();
  });

  swap.addEventListener('click', () => {
    const mine = looks.player.face;
    looks.player.face = looks.opp.face;
    looks.opp.face = mine;
    savePlayer();
    renderCircuit();
  });

  pname.addEventListener('input', () => {
    settings.playerName = cleanName(pname.value, 'CHALLENGER');
    saveSettings();
  });

  shareBtn.addEventListener('click', () => {
    const code = encodeChallenger({
      name: settings.playerName,
      face: looks.player.face,
      trunks: looks.player.trunks,
    });
    const url = `${location.origin}${location.pathname}#f=${code}`;
    navigator.clipboard.writeText(url).then(
      () => (shareMsg.textContent = 'Link copied'),
      () => {
        history.replaceState(null, '', url); // fallback: copy it from the address bar
        shareMsg.textContent = 'Copy the link from the address bar';
      },
    );
  });

  pause.addEventListener('click', togglePause);

  const showMute = (): void => {
    mute.textContent = 'Sound: ' + (settings.muted ? 'off' : 'on');
    quickMute.setAttribute('aria-pressed', String(!settings.muted));
  };
  showMute();
  mute.addEventListener('click', () => {
    settings.muted = !settings.muted;
    saveSettings();
    showMute();
    ac();
  });

  // data-calm lets the page CSS follow the same reduced-motion choice as the canvas.
  const syncCalm = (): void => {
    document.documentElement.toggleAttribute('data-calm', isReducedMotion());
  };
  rm.checked = isReducedMotion();
  syncCalm();
  matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', syncCalm);
  rm.addEventListener('change', () => {
    settings.reduceMotion = rm.checked;
    saveSettings();
    syncCalm();
  });

  // After a mouse click, hand focus back to the page so Space/Enter keep working as game keys.
  quickPause.addEventListener('click', () => pause.click());
  quickMute.addEventListener('click', () => mute.click());
  for (const b of [shuffle, swap, pause, mute, shareBtn, quickPause, quickMute]) {
    b.addEventListener('click', (e) => {
      if (e.detail > 0) b.blur();
    });
  }

  // Once a bout has started, collapse the panel; the "Wardrobe" button brings everything back.
  const panel = el<HTMLElement>('panel');
  const MORE = 'Wardrobe, controls and settings';
  const learn = el<HTMLButtonElement>('learn');
  learn.addEventListener('click', (e) => {
    const open = panel.toggleAttribute('data-expanded');
    learn.setAttribute('aria-expanded', String(open));
    learn.textContent = open ? 'Show less' : MORE;
    if (e.detail > 0) learn.blur();
  });

  // Select: pause a live bout and open the settings and help panel.
  const pad = el<HTMLElement>('pad');
  const select = pad.querySelector<HTMLButtonElement>('[data-sys="select"]');
  select?.addEventListener('click', (e) => {
    setPaused(true);
    if (panel.hasAttribute('data-compact') && !panel.hasAttribute('data-expanded')) learn.click();
    panel.scrollIntoView({ behavior: isReducedMotion() ? 'auto' : 'smooth', block: 'start' });
    if (e.detail > 0) select.blur();
  });

  const ctrls = el<HTMLButtonElement>('ctrls');
  const showCtrls = (): void => {
    pad.toggleAttribute('data-hide-controls', settings.hideControls);
    ctrls.textContent = 'Controls: ' + (settings.hideControls ? 'off' : 'on');
  };
  showCtrls();
  ctrls.addEventListener('click', (e) => {
    settings.hideControls = !settings.hideControls;
    saveSettings();
    showCtrls();
    if (e.detail > 0) ctrls.blur();
  });
  renderCircuit();

  let lastLabel = '';
  let lastDisabled = false;
  let lastScene = G.scene;
  let lastFighterId = G.selectedFighter.id;

  return () => {
    if (!panel.hasAttribute('data-compact') && G.scene !== 'title')
      panel.setAttribute('data-compact', '');
    const label = G.paused ? 'Resume' : 'Pause';
    const disabled = !G.paused && G.scene !== 'intro' && G.scene !== 'fight';
    if (label !== lastLabel) {
      pause.textContent = lastLabel = label;
      quickPause.setAttribute('aria-label', label);
      padBox.toggleAttribute('data-paused', G.paused);
    }
    if (disabled !== lastDisabled) {
      pause.disabled = lastDisabled = disabled;
      padBox.toggleAttribute('data-live', !disabled);
    }

    syncResults();
    syncPad();
    if (previewDue && !isFull()) updateWardrobePreview();

    if (G.scene !== lastScene || G.selectedFighter.id !== lastFighterId) {
      // A bout started from the page (circuit list, rematch) needs the controls, which on a
      // phone only exist in the full-screen view.
      if (G.scene === 'intro' && lastScene !== 'intro' && isTouchUI() && !isFull()) setFull(true);
      lastScene = G.scene;
      lastFighterId = G.selectedFighter.id;
      const curIdx = ROSTER.findIndex((f) => f.id === G.selectedFighter.id);
      if (G.scene === 'win' && curIdx >= 0 && curIdx < ROSTER.length - 1) {
        nextRival.textContent = 'Next rival';
      } else if (G.scene === 'win' && curIdx >= 0) {
        nextRival.textContent = 'Defend the title';
      } else if (G.scene === 'fight' || G.scene === 'intro') {
        nextRival.textContent = 'Restart bout';
      } else {
        nextRival.textContent = 'Fight';
      }
      renderCircuit();
    }
  };
}
