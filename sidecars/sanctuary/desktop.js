/* Stillwater Floating Companion v5.0.0 — Minimal Luxury Zero-Flicker 120Hz Controller */
(() => {
  'use strict';

  const STAGE_W = 388;
  const STAGE_H = 216;
  const PAD_X = 24;
  const PAD_TOP = 24;
  const PAD_BOT = 28;
  const PILL_W = 340;
  const PILL_H = 62;
  const PEEK_H = 150;
  const ORB_VIS = { compact: 88, medium: 104, large: 124 };
  const RING_CIRC = 2 * Math.PI * 56;
  const ACTIVE_STATES = new Set(['thinking', 'reading', 'coding', 'running', 'error']);
  const PULSE_LABELS = { idle: 'STILL', thinking: 'THINK', reading: 'READ', coding: 'CRAFT', running: 'RUN', done: 'DONE', error: 'ALERT' };
  const STYLE_ORDER = ['maiden', 'ring', 'pulse'];
  const STYLE_LABELS = { maiden: 'Maiden', ring: 'Koi', pulse: 'Liquid Pulse' };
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
  const rootEl = $('island-root');

  let lastSnap = null;
  let lastRev = '';
  let curView = initForm; // 'orb' | 'pill' | 'peek'
  let baseForm = initForm;
  let anchorX = 'right';
  let anchorY = 'bottom';
  let orbVis = ORB_VIS.medium;
  let autoRevealTimer = null;
  let lastAgentState = 'idle';
  let lastOnTop = null;
  let lastStopId = null;
  let pollTimer = null;
  let polling = false;
  let consecutiveFailures = 0;
  let lastTapAt = 0;

  // Instant first paint (0 startup morph)
  rootEl.classList.add('is-instant');
  rootEl.dataset.view = initForm;
  requestAnimationFrame(() => requestAnimationFrame(() => rootEl.classList.remove('is-instant')));

  // Exact sub-pixel click-through hit rect sent to Swift (0 OS window resize EVER!)
  function syncHitRect() {
    const w = curView === 'orb' ? orbVis : PILL_W;
    const h = curView === 'orb' ? orbVis : (curView === 'peek' ? PEEK_H : PILL_H);
    const x = anchorX === 'right' ? (STAGE_W - PAD_X - w) : PAD_X;
    const y = anchorY === 'top' ? PAD_TOP : (STAGE_H - PAD_BOT - h);
    postNative({ type: 'setHitRect', x, y, w, h });
  }

  window.__onAnchorSync = (ax, ay, instant) => {
    anchorX = ax === 'left' ? 'left' : 'right';
    anchorY = ay === 'top' ? 'top' : 'bottom';
    if (instant) rootEl.classList.add('is-instant');
    rootEl.dataset.anchorX = anchorX;
    rootEl.dataset.anchorY = anchorY;
    syncHitRect();
    if (instant) requestAnimationFrame(() => rootEl.classList.remove('is-instant'));
  };

  window.__onOverlayMoved = (x, y) => {
    void postApi('/api/prefs', { desktopPos: { x, y } });
  };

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

  // Fixed-HiDPI square canvas — never reallocates or blinks during 120Hz GPU morph!
  const canvas = $('desktop-canvas');
  const pond = new window.StillwaterPond(canvas, {
    orbMode: 'maiden',
    fixedSize: 132,
    onFeed() { void postApi('/api/action', { kind: 'feed' }); },
    onPat() {
      if (audio.enabled) audio.playFurinChime(0.20);
      void postApi('/api/action', { kind: 'pat' });
    },
  });
  pond.setConfig({ batteryGuard: false });

  // Pure 120Hz GPU Spring state transition — ZERO OS window resizing, 0.00% flicker!
  function setView(nextView, persistForm = false) {
    curView = nextView;
    rootEl.dataset.view = nextView;
    $('btn-peek-toggle').setAttribute('aria-pressed', String(nextView === 'peek'));
    $('btn-peek-toggle').title = nextView === 'peek' ? 'Collapse Quick Peek' : 'Quick Peek';
    syncHitRect();

    if (persistForm && (nextView === 'pill' || nextView === 'orb')) {
      baseForm = nextView;
      void postApi('/api/prefs', { desktopForm: nextView });
    }
  }

  // === DRAG + TAP + DOUBLE-CLICK ===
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
        setView(curView === 'orb' ? 'pill' : (curView === 'pill' ? 'peek' : 'pill'), curView === 'orb');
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
      setView('peek', false);
    } else if (curView === 'peek') {
      setView('pill', false);
    }
  };

  dragHandle.addEventListener('pointerup', finishDrag, true);
  dragHandle.addEventListener('pointercancel', finishDrag, true);
  canvas.addEventListener('pointerdown', e => e.stopImmediatePropagation(), true);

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

  function copyText(text, focusAfter = false) {
    const clean = String(text || '').trim();
    if (!clean) return;
    postNative({ type: 'copy', text: clean, focusAfter: Boolean(focusAfter) });
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(clean).catch(() => {});
    }
  }

  function buildHandoffMarkdown() {
    const ctx = lastSnap?.context || {};
    const changed = (ctx.files || []).filter(f => f.status !== 'read');
    const cmds = (ctx.commands || []).slice(0, 5);
    const lines = [
      `## Session Handoff (${ctx.model || 'Antigravity'})`,
      `- Context: ${Number(ctx.usedPercent || 0).toFixed(1)}% (${formatCompact(ctx.usedTokens)} / ${formatCompact(ctx.limitTokens)}, ${ctx.cacheHitPercent || 0}% cache hit)`,
      `- Activity: ${ctx.turns || 0} turns, ${ctx.toolCalls || 0} tool calls`,
    ];
    if (changed.length) {
      lines.push('', '### Modified & Created Files');
      for (const f of changed) {
        lines.push(`- [${f.status === 'created' ? 'A' : 'M'}] \`${f.path}\`${f.count > 1 ? ` (×${f.count})` : ''}`);
      }
    }
    if (cmds.length) {
      lines.push('', '### Recent Commands');
      for (const c of cmds) lines.push(`- \`${c.cmd}\``);
    }
    return lines.join('\n');
  }

  function updateLiveClocksAndRing() {
    if (!lastSnap) return;
    const f = lastSnap.focus;
    const focusRunning = Boolean(f?.running && f?.endsAt);
    const pct = Math.max(0, Math.min(100, Number(lastSnap.context?.usedPercent || 0)));

    let secFocus = f ? f.remainSec : 25 * 60;
    if (focusRunning) secFocus = Math.max(0, Math.ceil((f.endsAt - Date.now()) / 1000));
    const focusFrac = (f?.totalSec || 1500) > 0 ? Math.max(0, Math.min(1, secFocus / (f?.totalSec || 1500))) : 1;

    $('peek-focus-clock').textContent = formatMmSs(secFocus);
    $('btn-focus-toggle').setAttribute('aria-pressed', String(focusRunning));
    $('peek-focus-fill').style.width = `${(focusFrac * 100).toFixed(1)}%`;

    if (focusRunning) {
      $('ring-fill').setAttribute('stroke-dashoffset', (RING_CIRC * (1 - focusFrac)).toFixed(2));
      $('liquid-fill').style.width = `${Math.max(2, Math.round(focusFrac * 100))}%`;
      rootEl.dataset.ctxTier = 'focus';
      $('pulse-num').textContent = formatMmSs(secFocus);
      $('pulse-sub').textContent = 'FOCUS';
    } else {
      $('ring-fill').setAttribute('stroke-dashoffset', (RING_CIRC * (1 - pct / 100)).toFixed(2));
      $('liquid-fill').style.width = `${Math.max(2, Math.round(pct))}%`;
      rootEl.dataset.ctxTier = pct >= 82 ? 'high' : pct >= 65 ? 'warm' : 'calm';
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

  function applySnapshot(snap) {
    if (!snap || snap.unchanged) return;
    lastSnap = snap;
    if (snap.rev) lastRev = snap.rev;
    const { hook, context, prefs } = snap;
    const state = hook?.state || 'idle';
    const style = STYLE_ORDER.includes(prefs?.desktopStyle) ? prefs.desktopStyle : 'maiden';
    const desiredForm = prefs?.desktopForm === 'orb' ? 'orb' : 'pill';
    const nextOrbVis = ORB_VIS[prefs?.desktopSize || 'medium'] || ORB_VIS.medium;

    rootEl.dataset.state = state;
    rootEl.dataset.style = style;
    rootEl.dataset.ghost = String(Boolean(prefs?.desktopGhost));
    if (nextOrbVis !== orbVis) {
      orbVis = nextOrbVis;
      rootEl.style.setProperty('--orb-vis', `${orbVis}px`);
      if (curView === 'orb') syncHitRect();
    }

    if (desiredForm !== baseForm) {
      baseForm = desiredForm;
      if (curView !== 'peek') setView(desiredForm, false);
    }

    if (state !== lastAgentState) {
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
    const cacheVal = context?.cacheHitPercent > 0 ? context.cacheHitPercent : (context?.avgCacheHitPercent || 0);

    $('tele-pct').textContent = `${Math.round(pct)}%`;
    $('tele-tokens').textContent = `${formatCompact(used)}/${formatCompact(lim)}`;
    const extraEl = $('tele-extra');
    if (context?.estTurnsLeft !== null && context?.estTurnsLeft !== undefined && context?.burnRatePerTurn > 0 && pct >= 40) {
      extraEl.textContent = `~${context.estTurnsLeft} left`;
    } else if (used > 0 && cacheVal > 0) {
      extraEl.textContent = `${cacheVal}% hit`;
    } else {
      extraEl.textContent = '0 overhead';
    }

    const urgentCompact = pct >= 65 || (context?.estTurnsLeft !== null && context?.estTurnsLeft !== undefined && context.estTurnsLeft <= 5 && used > 120_000);
    $('btn-quick-compact').classList.toggle('is-urgent', urgentCompact);

    $('btn-style-cycle').title = `Visual: ${STYLE_LABELS[style] || 'Maiden'} (click to cycle)`;
    $('btn-ghost-toggle').setAttribute('aria-pressed', String(Boolean(prefs?.desktopGhost)));

    pond.setOrbMode(style === 'ring' ? 'ring' : 'maiden');
    pond.setExternalPause(style === 'pulse');
    pond.setAgentState(state);
    pond.setConfig({ lanternLit: prefs?.lanternLit ?? true, batteryGuard: false });

    if ((prefs?.soundMaster === false || (prefs?.soundOwner && prefs.soundOwner !== 'desktop')) && audio.enabled) {
      audio.setEnabled(false);
      $('btn-audio-toggle').setAttribute('aria-pressed', 'false');
    }
    audio.setVolumes(prefs?.volumes || {});
    applyTheme();
    updateLiveClocksAndRing();

    const onTop = prefs?.desktopAlwaysOnTop !== false;
    if (lastOnTop !== null && onTop !== lastOnTop) {
      postNative({ type: 'setAlwaysOnTop', value: onTop });
    }
    lastOnTop = onTop;
  }

  // === CLEAN MINIMAL BUTTON WIRING ===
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

  $('btn-peek-toggle').addEventListener('click', e => {
    e.stopPropagation();
    if (autoRevealTimer) clearTimeout(autoRevealTimer);
    setView(curView === 'peek' ? 'pill' : 'peek', false);
  });

  $('btn-focus-app').addEventListener('click', e => {
    e.stopPropagation();
    postNative({ type: 'focusApp' });
  });

  $('btn-quick-compact').addEventListener('click', () => {
    copyText('/compact', true);
    const lbl = $('compact-lbl');
    lbl.textContent = 'Copied ✓';
    setTimeout(() => { lbl.textContent = '/compact'; }, 1200);
    setView('pill', false);
  });

  $('btn-quick-handoff').addEventListener('click', () => {
    copyText(buildHandoffMarkdown(), false);
    const lbl = $('handoff-lbl');
    lbl.textContent = 'Copied ✓';
    setTimeout(() => { lbl.textContent = 'Copy Handoff'; }, 1400);
  });

  $('btn-focus-toggle').addEventListener('click', () => void postApi('/api/action', { kind: 'focus_toggle' }));

  $('btn-style-cycle').addEventListener('click', () => {
    const cur = lastSnap?.prefs?.desktopStyle || 'maiden';
    const next = STYLE_ORDER[(STYLE_ORDER.indexOf(cur) + 1) % STYLE_ORDER.length];
    void postApi('/api/prefs', { desktopStyle: next });
  });

  $('btn-audio-toggle').addEventListener('click', () => {
    const next = !audio.enabled;
    audio.setEnabled(next);
    $('btn-audio-toggle').setAttribute('aria-pressed', String(next));
    void postApi('/api/prefs', { soundMaster: next, soundOwner: next ? 'desktop' : null });
  });

  $('btn-ghost-toggle').addEventListener('click', () => {
    void postApi('/api/prefs', { desktopGhost: !Boolean(lastSnap?.prefs?.desktopGhost) });
  });

  $('btn-close-overlay').addEventListener('click', e => {
    e.stopPropagation();
    void postApi('/api/desktop', { action: 'stop' }).finally(() => {
      postNative({ type: 'close' });
    });
  });

  $('island-surface').addEventListener('contextmenu', e => {
    e.preventDefault();
    setView(curView === 'peek' ? baseForm : 'peek', false);
  });

  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);
  setInterval(() => {
    if (lastSnap?.focus?.running || lastSnap?.turn?.active) {
      updateLiveClocksAndRing();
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

  syncHitRect();
  applyTheme();
  void poll();
})();
