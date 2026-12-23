/* Stillwater Dynamic Sanctuary v4.0.0 — Adaptive Hybrid HUD (Adaptive Polling + Rev Short-Circuit + Rich Hooks) */
(() => {
  'use strict';

  const RING_CIRC = 2 * Math.PI * 56;
  const ORB_SIZES = { compact: 140, medium: 160, large: 184 };
  const PILL_DIM = { w: 404, h: 120 };
  const DRAWER_BASE_H = 454;
  const DRAWER_PINS_H = 492;
  const ACTIVE_STATES = new Set(['thinking', 'reading', 'coding', 'running', 'error']);
  const PULSE_LABELS = { idle: 'STILL', thinking: 'THINK', reading: 'READ', coding: 'CRAFT', running: 'RUN', done: 'DONE', error: 'ALERT' };

  const STYLE_ORDER = ['maiden', 'ring', 'pulse'];
  const STYLE_LABELS = { maiden: 'Maiden', ring: 'Koi', pulse: 'Pulse' };
  const STATE_TITLES = {
    idle: 'Stillwater · Ready',
    thinking: 'Reflecting…',
    reading: 'Reading',
    coding: 'Crafting',
    running: 'Running',
    done: 'Task complete',
    error: 'Attention needed',
  };

  const BRIDGE_TOKEN = document.querySelector('meta[name="stillwater-token"]')?.content || '';
  const $ = id => document.getElementById(id);

  const postNative = payload => {
    try {
      window.webkit?.messageHandlers?.overlay?.postMessage(payload);
    } catch {}
  };

  function apiHeaders(extra = {}) {
    return BRIDGE_TOKEN ? { ...extra, 'X-Stillwater-Token': BRIDGE_TOKEN } : extra;
  }

  const initForm = new URLSearchParams(location.search).get('form') === 'orb' ? 'orb' : 'pill';
  const audio = new window.ZenAudioEngine();
  let lastSnap = null;
  let lastRev = '';
  let curView = initForm;
  let curHubTab = 'live'; // 'live' | 'queue'
  let userPinnedHubTab = false;
  let baseForm = initForm;
  let autoRevealTimer = null;
  let lastAgentState = 'idle';
  let lastSizeKey = null;
  let lastOnTop = null;
  let lastStopId = null;
  let lastPinCount = 0;
  let lastFeedKey = '';
  let lastPinsKey = '';
  let scratchSaveTimer = null;
  let feedbackTimer = null;
  let pollTimer = null;
  let polling = false;
  let relTimeTick = 0;
  let consecutiveFailures = 0;
  let lastTapAt = 0;

  $('island-root').dataset.view = initForm;

  // Strictly mirrors Antigravity Light/Dark (no manual weather override!)
  function isDark() {
    const hostTheme = lastSnap?.prefs?.hostTheme;
    if (hostTheme === 'dark') return true;
    if (hostTheme === 'light') return false;
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  }

  function applyTheme() {
    const dark = isDark();
    document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
    pond.setMood(dark ? 'moonlit' : 'morning');
  }

  function formatCompact(n) {
    if (!Number.isFinite(n) || n <= 0) return '0';
    if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
    if (n >= 1000) return `${(n / 1000).toFixed(n >= 100_000 ? 0 : 1)}k`;
    return String(Math.round(n));
  }

  function formatMmSs(sec) {
    const s = Math.max(0, Math.round(sec));
    return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  }

  function formatRelTime(ts) {
    if (!ts) return '';
    const s = Math.max(0, Math.round((Date.now() - ts) / 1000));
    if (s < 5) return 'now';
    if (s < 60) return `${s}s`;
    const m = Math.round(s / 60);
    return m < 60 ? `${m}m` : `${Math.round(m / 60)}h`;
  }

  function defaultHubHint() {
    return curHubTab === 'queue' ? 'Saved locally' : (lastSnap?.hook?.recentEvents?.length ? 'Hooks live' : '0 tokens');
  }

  function flashFeedback(msg, ms = 2200) {
    const el = $('hub-feedback');
    if (!el) return;
    el.textContent = msg;
    if (feedbackTimer) clearTimeout(feedbackTimer);
    feedbackTimer = setTimeout(() => { el.textContent = defaultHubHint(); }, ms);
  }

  const canvas = $('desktop-canvas');
  const pond = new window.StillwaterPond(canvas, {
    orbMode: 'maiden',
    onFeed() { void postApi('/api/action', { kind: 'feed' }); },
    onPat() {
      if (audio.enabled) audio.playFurinChime(0.20);
      void postApi('/api/action', { kind: 'pat' });
    },
  });
  pond.setConfig({ batteryGuard: false });

  function targetDimsFor(view) {
    const szKey = lastSnap?.prefs?.desktopSize || 'medium';
    const orbSz = ORB_SIZES[szKey] || 160;
    if (view === 'orb') return { width: orbSz, height: orbSz, allowKey: false };
    if (view === 'drawer') {
      const hasPins = curHubTab === 'queue' && Boolean(lastSnap?.scratchpad?.pins?.length);
      return { width: PILL_DIM.w, height: hasPins ? DRAWER_PINS_H : DRAWER_BASE_H, allowKey: curHubTab === 'queue' };
    }
    return { width: PILL_DIM.w, height: PILL_DIM.h, allowKey: false };
  }

  function setHubTab(tab, explicit = false) {
    const next = tab === 'queue' ? 'queue' : 'live';
    if (explicit) userPinnedHubTab = true;
    curHubTab = next;
    $('hub-section').dataset.hub = next;
    $('tab-live').classList.toggle('is-on', next === 'live');
    $('tab-live').setAttribute('aria-selected', String(next === 'live'));
    $('tab-queue').classList.toggle('is-on', next === 'queue');
    $('tab-queue').setAttribute('aria-selected', String(next === 'queue'));
    $('pane-live').hidden = next !== 'live';
    $('pane-queue').hidden = next !== 'queue';
    $('hub-feedback').textContent = defaultHubHint();

    if (curView === 'drawer') {
      const { width, height, allowKey } = targetDimsFor('drawer');
      postNative({ type: 'morph', width, height, allowKey, instant: false });
      if (next === 'queue' && explicit) {
        requestAnimationFrame(() => $('scratch-input')?.focus());
      }
    }
  }

  function setView(view, persistForm = false, instant = false) {
    curView = view;
    const root = $('island-root');
    root.dataset.view = view;
    $('btn-drawer-toggle').setAttribute('aria-pressed', String(view === 'drawer'));
    $('btn-drawer-toggle').title = view === 'drawer' ? 'Collapse to Dynamic Pill' : 'Open Command Drawer';

    if (view !== 'drawer') userPinnedHubTab = false;
    const { width, height, allowKey } = targetDimsFor(view);
    postNative({ type: 'morph', width, height, allowKey, instant: Boolean(instant) });

    requestAnimationFrame(() => pond.resize());
    setTimeout(() => pond.resize(), 180);

    if (persistForm && (view === 'pill' || view === 'orb')) {
      baseForm = view;
      void postApi('/api/prefs', { desktopForm: view });
    }
  }

  function ensureWindowFitsView() {
    if (!window.webkit?.messageHandlers?.overlay) return;
    const { width, height, allowKey } = targetDimsFor(curView);
    if (Math.abs(window.innerWidth - width) > 3 || Math.abs(window.innerHeight - height) > 3) {
      postNative({ type: 'morph', width, height, allowKey, instant: true });
      requestAnimationFrame(() => pond.resize());
    }
  }

  // === DRAG + TAP + DOUBLE-CLICK ON TOP BAND & JEWEL ===
  const dragHandle = $('drag-handle');
  let downX = 0;
  let downY = 0;
  let dragging = false;
  let activePointer = null;

  dragHandle.addEventListener('pointerdown', e => {
    if (e.button !== 0 || e.target.closest('button')) return;
    activePointer = e.pointerId;
    downX = e.clientX;
    downY = e.clientY;
    dragging = false;
    dragHandle.setPointerCapture(e.pointerId);
  }, true);

  dragHandle.addEventListener('pointermove', e => {
    if (activePointer !== e.pointerId) return;
    if (!dragging && Math.hypot(e.clientX - downX, e.clientY - downY) > 5) {
      dragging = true;
      dragHandle.classList.add('is-dragging');
      postNative({ type: 'dragStart' });
    }
    if (dragging) {
      e.stopImmediatePropagation();
      postNative({ type: 'dragMove' });
    }
  }, true);

  const finishDrag = e => {
    if (activePointer !== e.pointerId) return;
    activePointer = null;
    try { dragHandle.releasePointerCapture(e.pointerId); } catch {}
    if (dragging) {
      dragging = false;
      dragHandle.classList.remove('is-dragging');
      postNative({ type: 'dragEnd' });
      return;
    }
    const now = performance.now();
    if (now - lastTapAt < 300) {
      lastTapAt = 0;
      postNative({ type: 'focusApp' });
      return;
    }
    lastTapAt = now;

    if (e.target.closest('#jewel-lens')) {
      const style = lastSnap?.prefs?.desktopStyle || 'maiden';
      if (style === 'pulse') {
        const next = curView === 'orb' ? 'pill' : (curView === 'pill' ? 'drawer' : 'pill');
        setView(next, next !== 'drawer');
        return;
      }
      const rect = canvas.getBoundingClientRect();
      const nx = (e.clientX - rect.left) / Math.max(1, rect.width);
      const ny = (e.clientY - rect.top) / Math.max(1, rect.height);
      if (pond.orbMode === 'maiden' && pond._isPointOnMaiden(nx, ny)) {
        pond.triggerPat();
      } else {
        pond.dropFood(nx, ny);
      }
    } else if (curView === 'pill') {
      setView('drawer', false);
    }
  };

  dragHandle.addEventListener('pointerup', finishDrag, true);
  dragHandle.addEventListener('pointercancel', finishDrag, true);
  canvas.addEventListener('pointerdown', e => e.stopImmediatePropagation(), true);

  window.__onOverlayMoved = (x, y) => {
    void postApi('/api/prefs', { desktopPos: { x, y } });
  };

  // Native macOS NSPasteboard callback for 1-click "+ Paste"
  window.__onClipboardRead = text => {
    const clip = String(text || '').trim();
    if (!clip) {
      flashFeedback('Clipboard empty');
      return;
    }
    const inp = $('scratch-input');
    const cur = inp.value.trim();
    inp.value = cur ? `${cur}\n${clip}` : clip;
    inp.focus();
    void postApi('/api/scratchpad', { action: 'draft', draft: inp.value });
    flashFeedback('Pasted clipboard ✓');
  };

  async function postApi(path, body) {
    try {
      const res = await fetch(path, {
        method: 'POST',
        headers: apiHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(body),
      });
      if (res.ok) applySnapshot(await res.json());
    } catch {}
  }

  function updateLiveClocksAndRing() {
    if (!lastSnap) return;
    const root = $('island-root');
    const f = lastSnap.focus;
    const focusRunning = Boolean(f?.running && f?.endsAt);
    const pct = Math.max(0, Math.min(100, Number(lastSnap.context?.usedPercent || 0)));

    let secFocus = f ? f.remainSec : 25 * 60;
    if (focusRunning) secFocus = Math.max(0, Math.ceil((f.endsAt - Date.now()) / 1000));
    $('drawer-focus-clock').textContent = formatMmSs(secFocus);
    $('btn-drawer-focus').textContent = focusRunning ? 'Pause' : (secFocus < (f?.totalSec || 1500) && secFocus > 0 ? 'Resume' : 'Start');

    if (focusRunning) {
      const frac = f.totalSec > 0 ? secFocus / f.totalSec : 0;
      $('ring-fill').setAttribute('stroke-dashoffset', (RING_CIRC * (1 - frac)).toFixed(2));
      $('liquid-fill').style.width = `${Math.round(frac * 100)}%`;
      root.dataset.ctxTier = 'focus';
      $('pulse-num').textContent = formatMmSs(secFocus);
      $('pulse-sub').textContent = 'FOCUS';
    } else {
      $('ring-fill').setAttribute('stroke-dashoffset', (RING_CIRC * (1 - pct / 100)).toFixed(2));
      $('liquid-fill').style.width = `${Math.max(2, Math.round(pct))}%`;
      root.dataset.ctxTier = pct >= 82 ? 'high' : pct >= 65 ? 'warm' : 'calm';
      $('pulse-num').textContent = `${Math.round(pct)}%`;
      const st = lastSnap.hook?.state || 'idle';
      $('pulse-sub').textContent = PULSE_LABELS[st] || 'STILL';
    }

    const clockEl = $('tele-clock');
    if (lastSnap.turn?.active && lastSnap.turn?.startedAt) {
      const elapsed = Math.max(0, Math.floor((Date.now() - lastSnap.turn.startedAt) / 1000));
      clockEl.textContent = formatMmSs(elapsed);
      clockEl.hidden = false;
    } else if (focusRunning) {
      clockEl.textContent = formatMmSs(secFocus);
      clockEl.hidden = false;
    } else {
      clockEl.hidden = true;
    }
  }

  function renderLiveFeed(events) {
    const items = (events || []).slice(-3).reverse();
    const key = items.map(e => `${e.label}|${e.kind}|${e.at}`).join(';;');
    if (key === lastFeedKey) return;
    lastFeedKey = key;
    const list = $('live-feed');
    list.textContent = '';
    if (!items.length) {
      const li = document.createElement('li');
      li.className = 'live-empty';
      li.textContent = 'Watching Antigravity hooks in real time (0 tokens).';
      list.appendChild(li);
      return;
    }
    for (const ev of items) {
      const li = document.createElement('li');
      li.className = 'live-item';
      const dot = document.createElement('span');
      dot.className = 'live-dot';
      dot.dataset.kind = ev.kind || 'idle';
      const lbl = document.createElement('span');
      lbl.className = 'live-lbl';
      lbl.textContent = ev.label || 'Activity';
      const tm = document.createElement('span');
      tm.className = 'live-time mono';
      tm.dataset.ts = String(ev.at || '');
      tm.textContent = formatRelTime(ev.at);
      li.append(dot, lbl, tm);
      list.appendChild(li);
    }
  }

  function renderPins(pins) {
    const list = pins || [];
    const key = list.map(p => `${p.id}:${p.text}`).join(';;');
    if (key === lastPinsKey) return;
    lastPinsKey = key;
    const box = $('pin-list');
    box.textContent = '';
    const count = list.length;
    if (!count) {
      box.hidden = true;
    } else {
      box.hidden = false;
      for (const pin of list) {
        const chip = document.createElement('span');
        chip.className = 'pin-chip';
        const copyBtn = document.createElement('button');
        copyBtn.className = 'pin-copy';
        copyBtn.type = 'button';
        copyBtn.textContent = pin.text;
        copyBtn.title = `Click to copy: ${pin.text}`;
        copyBtn.addEventListener('click', () => {
          copyText(pin.text, false);
          flashFeedback('Snippet copied ✓');
        });
        const delBtn = document.createElement('button');
        delBtn.className = 'pin-del';
        delBtn.type = 'button';
        delBtn.textContent = '×';
        delBtn.title = 'Remove snippet';
        delBtn.addEventListener('click', () => {
          void postApi('/api/scratchpad', { action: 'delete_pin', id: pin.id });
        });
        chip.append(copyBtn, delBtn);
        box.appendChild(chip);
      }
    }
    if ((count > 0) !== (lastPinCount > 0) && curView === 'drawer' && curHubTab === 'queue') {
      const { width, height, allowKey } = targetDimsFor('drawer');
      postNative({ type: 'morph', width, height, allowKey, instant: false });
    }
    lastPinCount = count;
  }

  function copyText(text, focusAfter) {
    const clean = String(text || '').trim();
    if (!clean) return;
    postNative({ type: 'copy', text: clean, focusAfter: Boolean(focusAfter) });
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(clean).catch(() => {});
    }
  }

  function triggerCopyAndJump() {
    const txt = $('scratch-input').value.trim();
    if (!txt) {
      postNative({ type: 'focusApp' });
      return;
    }
    copyText(txt, true);
    flashFeedback('Copied & jumped');
    setView('pill', false);
  }

  function applySnapshot(snap) {
    if (!snap || snap.unchanged) return;
    lastSnap = snap;
    if (snap.rev) lastRev = snap.rev;
    const { hook, context, prefs, focus, scratchpad } = snap;
    const state = hook?.state || 'idle';
    const style = STYLE_ORDER.includes(prefs?.desktopStyle) ? prefs.desktopStyle : 'maiden';
    const desiredForm = prefs?.desktopForm === 'orb' ? 'orb' : 'pill';

    const root = $('island-root');
    root.dataset.state = state;
    root.dataset.style = style;
    root.dataset.ghost = String(Boolean(prefs?.desktopGhost));

    if (desiredForm !== baseForm) {
      baseForm = desiredForm;
      if (curView !== 'drawer') setView(desiredForm, false);
    }

    // Adaptive Hybrid auto-switch: show Live feed when Agent becomes active (unless user is typing!)
    if (state !== lastAgentState) {
      if (ACTIVE_STATES.has(state) && !userPinnedHubTab && document.activeElement !== $('scratch-input')) {
        setHubTab('live', false);
      }
      if ((state === 'done' || state === 'error') && curView === 'orb' && prefs?.desktopAutoReveal !== false) {
        setView('pill', false);
        if (autoRevealTimer) clearTimeout(autoRevealTimer);
        autoRevealTimer = setTimeout(() => {
          if (curView === 'pill' && baseForm === 'orb') setView('orb', false);
        }, 5500);
      }
      lastAgentState = state;
    }

    if (hook?.lastStopEventId && hook.lastStopEventId !== lastStopId) {
      const wasInit = lastStopId !== null;
      lastStopId = hook.lastStopEventId;
      if (wasInit && state === 'done' && prefs?.completionChime && audio.enabled) {
        audio.playBambooKnock();
      }
    }

    if (ACTIVE_STATES.has(state) && state !== 'error' && hook?.actionLabel) {
      $('tele-title').textContent = hook.actionLabel;
    } else {
      $('tele-title').textContent = STATE_TITLES[state] || 'Stillwater · Ready';
    }

    const pct = Number(context?.usedPercent || 0);
    const used = Number(context?.usedTokens || 0);
    const lim = Number(context?.limitTokens || 512_000);
    const free = Math.max(0, lim - used);
    $('tele-pct').textContent = `${Math.round(pct)}%`;
    $('tele-tokens').textContent = `${formatCompact(used)}/${formatCompact(lim)}`;
    const cacheVal = context?.cacheHitPercent > 0 ? context.cacheHitPercent : (context?.avgCacheHitPercent || 0);
    const cacheEl = $('tele-cache');
    const cacheSep = cacheEl.previousElementSibling;
    if (used > 0 && cacheVal > 0) {
      cacheEl.textContent = `${cacheVal}% hit`;
      cacheEl.hidden = false;
      if (cacheSep) cacheSep.hidden = false;
    } else {
      cacheEl.hidden = true;
      if (cacheSep) cacheSep.hidden = true;
    }

    const turns = Number(context?.turns || 0);
    $('tile-ctx-val').textContent = `${pct.toFixed(1)}%`;
    $('tile-ctx-sub').textContent = pct >= 75
      ? 'Try /compact'
      : (context?.estTurnsLeft !== null && context?.estTurnsLeft !== undefined && context?.burnRatePerTurn > 0)
        ? `~${context.estTurnsLeft} steps left`
        : `${formatCompact(free)} free`;
    $('tile-cache-val').textContent = used > 0 && cacheVal > 0 ? `${cacheVal}%` : '—';
    $('tile-model-sub').textContent = context?.model || 'Antigravity';
    $('tile-turn-val').textContent = `${turns} ${turns === 1 ? 'turn' : 'turns'}`;
    $('tile-tool-sub').textContent = `${context?.toolCalls || 0} tools`;

    // Highlight /compact quick action when context >= 65%
    $('btn-quick-compact').classList.toggle('is-urgent', pct >= 65);

    renderLiveFeed(hook?.recentEvents || []);

    const curMins = Math.round((focus?.totalSec || 1500) / 60);
    document.querySelectorAll('[data-fmin]').forEach(b => {
      b.classList.toggle('is-on', Number(b.dataset.fmin) === curMins);
    });

    const inp = $('scratch-input');
    if (scratchpad && document.activeElement !== inp && inp.value !== scratchpad.draft) {
      inp.value = scratchpad.draft || '';
    }
    const pinList = scratchpad?.pins || [];
    const qCount = (scratchpad?.draft?.trim() ? 1 : 0) + pinList.length;
    const badge = $('queue-badge');
    badge.hidden = qCount === 0;
    if (qCount > 0) badge.textContent = String(qCount);
    renderPins(pinList);

    if (!feedbackTimer) $('hub-feedback').textContent = defaultHubHint();

    $('style-lbl').textContent = STYLE_LABELS[style] || 'Maiden';
    $('btn-ghost-toggle').setAttribute('aria-pressed', String(Boolean(prefs?.desktopGhost)));

    pond.setOrbMode(style === 'ring' ? 'ring' : 'maiden');
    pond.setExternalPause(style === 'pulse');
    pond.setAgentState(state);
    pond.setConfig({
      lanternLit: prefs?.lanternLit ?? true,
      batteryGuard: false,
    });
    if (prefs?.soundMaster === false && audio.enabled) {
      audio.setEnabled(false);
      $('btn-audio-toggle').setAttribute('aria-pressed', 'false');
      $('audio-lbl').textContent = 'Sound';
    }

    audio.setVolumes(prefs?.volumes || {});
    applyTheme();
    updateLiveClocksAndRing();
    ensureWindowFitsView();

    const szKey = prefs?.desktopSize || 'medium';
    if (lastSizeKey !== null && szKey !== lastSizeKey && curView === 'orb') {
      const sz = ORB_SIZES[szKey] || 160;
      postNative({ type: 'morph', width: sz, height: sz, allowKey: false });
    }
    lastSizeKey = szKey;

    const onTop = prefs?.desktopAlwaysOnTop !== false;
    if (lastOnTop !== null && onTop !== lastOnTop) {
      postNative({ type: 'setAlwaysOnTop', value: onTop });
    }
    lastOnTop = onTop;
  }

  // === BUTTON WIRING ===
  $('btn-orb-expand').addEventListener('click', e => {
    e.stopPropagation();
    if (autoRevealTimer) clearTimeout(autoRevealTimer);
    setView('pill', true);
  });

  $('btn-collapse-orb').addEventListener('click', e => {
    e.stopPropagation();
    if (autoRevealTimer) clearTimeout(autoRevealTimer);
    setView('orb', true);
  });

  $('btn-drawer-toggle').addEventListener('click', e => {
    e.stopPropagation();
    if (autoRevealTimer) clearTimeout(autoRevealTimer);
    if (curView === 'drawer') setView('pill', false);
    else setView('drawer', false);
  });

  $('btn-focus-app').addEventListener('click', e => {
    e.stopPropagation();
    postNative({ type: 'focusApp' });
  });

  $('btn-close-overlay').addEventListener('click', e => {
    e.stopPropagation();
    void postApi('/api/desktop', { action: 'stop' }).finally(() => {
      postNative({ type: 'close' });
    });
  });

  // Hybrid Hub tabs
  document.querySelectorAll('[data-hub-tab]').forEach(btn => {
    btn.addEventListener('click', () => setHubTab(btn.dataset.hubTab, true));
  });

  // Smart Live actions
  $('btn-quick-compact').addEventListener('click', () => {
    copyText('/compact', true);
    flashFeedback('Copied /compact ✓');
    setView('pill', false);
  });

  $('btn-quick-feed').addEventListener('click', () => {
    pond.dropFood();
    flashFeedback('Fed the koi ✓', 1500);
  });

  $('btn-quick-pat').addEventListener('click', () => {
    pond.triggerPat();
    flashFeedback('Calm ripples ✓', 1500);
  });

  // 1-click macOS Clipboard Grab
  $('btn-paste-clip').addEventListener('click', () => {
    if (window.webkit?.messageHandlers?.overlay) {
      postNative({ type: 'readClipboard' });
    } else if (navigator.clipboard?.readText) {
      navigator.clipboard.readText().then(t => window.__onClipboardRead(t)).catch(() => flashFeedback('Clipboard unavailable'));
    }
  });

  // Queue textarea (ensures native key focus on click + Cmd+Enter Copy & Jump)
  $('scratch-input').addEventListener('pointerdown', () => {
    postNative({ type: 'setKeyFocus', allowKey: true });
  });

  $('scratch-input').addEventListener('input', e => {
    const val = e.target.value;
    if (scratchSaveTimer) clearTimeout(scratchSaveTimer);
    scratchSaveTimer = setTimeout(() => {
      void postApi('/api/scratchpad', { action: 'draft', draft: val });
    }, 350);
  });

  $('scratch-input').addEventListener('keydown', e => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      triggerCopyAndJump();
    }
  });

  $('btn-copy-jump').addEventListener('click', triggerCopyAndJump);

  $('btn-copy-only').addEventListener('click', () => {
    const txt = $('scratch-input').value.trim();
    if (!txt) { flashFeedback('Nothing to copy'); return; }
    copyText(txt, false);
    flashFeedback('Copied ✓');
  });

  $('btn-pin-note').addEventListener('click', () => {
    const txt = $('scratch-input').value.trim();
    if (!txt) { flashFeedback('Type a note first'); return; }
    void postApi('/api/scratchpad', { action: 'pin', text: txt });
    $('scratch-input').value = '';
    flashFeedback('Pinned ✓');
  });

  $('btn-drawer-focus').addEventListener('click', () => {
    void postApi('/api/action', { kind: 'focus_toggle' });
  });
  document.querySelectorAll('[data-fmin]').forEach(btn => {
    btn.addEventListener('click', () => {
      void postApi('/api/action', { kind: 'focus_set', minutes: Number(btn.dataset.fmin) || 25 });
    });
  });

  $('btn-style-cycle').addEventListener('click', () => {
    const cur = lastSnap?.prefs?.desktopStyle || 'maiden';
    const next = STYLE_ORDER[(STYLE_ORDER.indexOf(cur) + 1) % STYLE_ORDER.length];
    void postApi('/api/prefs', { desktopStyle: next });
  });

  $('btn-audio-toggle').addEventListener('click', () => {
    const next = !audio.enabled;
    audio.setEnabled(next);
    $('btn-audio-toggle').setAttribute('aria-pressed', String(next));
    $('audio-lbl').textContent = next ? 'Playing' : 'Sound';
    void postApi('/api/prefs', { soundMaster: next });
  });

  $('btn-ghost-toggle').addEventListener('click', () => {
    const cur = Boolean(lastSnap?.prefs?.desktopGhost);
    void postApi('/api/prefs', { desktopGhost: !cur });
  });

  $('island-surface').addEventListener('contextmenu', e => {
    e.preventDefault();
    if (curView === 'drawer') setView(baseForm, false);
    else setView('drawer', false);
  });

  window.addEventListener('keydown', e => {
    if (e.key === 'Escape' && curView === 'drawer') {
      setView(baseForm, false);
    }
  });

  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);
  setInterval(() => {
    if (lastSnap?.focus?.running || lastSnap?.turn?.active) {
      updateLiveClocksAndRing();
    }
    relTimeTick++;
    if (relTimeTick % 5 === 0) {
      document.querySelectorAll('.live-time[data-ts]').forEach(el => {
        const ts = Number(el.dataset.ts);
        if (ts) el.textContent = formatRelTime(ts);
      });
    }
  }, 1000);

  function scheduleNextPoll() {
    if (pollTimer) clearTimeout(pollTimer);
    const isActive = ACTIVE_STATES.has(lastSnap?.hook?.state);
    pollTimer = setTimeout(() => void poll(), isActive ? 800 : 2400);
  }

  async function poll() {
    if (polling) return;
    polling = true;
    try {
      const url = lastRev ? `/api/state?since=${encodeURIComponent(lastRev)}` : '/api/state';
      const res = await fetch(url, { cache: 'no-store', headers: apiHeaders() });
      if (!res.ok) throw new Error('bad status');
      consecutiveFailures = 0;
      const snap = await res.json();
      if (snap && !snap.unchanged) applySnapshot(snap);
    } catch {
      consecutiveFailures++;
      if (consecutiveFailures >= 8) {
        postNative({ type: 'close' });
      }
    } finally {
      polling = false;
      scheduleNextPoll();
    }
  }

  applyTheme();
  void poll();
})();
