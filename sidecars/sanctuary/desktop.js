/* Stillwater Dynamic Sanctuary v4.1.0 — 120Hz GPU Spring Morph + Live/Files/Queue Mission HUD */
(() => {
  'use strict';

  const RING_CIRC = 2 * Math.PI * 56;
  const ORB_SIZES = { compact: 140, medium: 160, large: 184 };
  const ORB_VIS = { compact: 96, medium: 116, large: 140 };
  const PILL_DIM = { w: 404, h: 112 };
  const DRAWER_DIM = { w: 404, h: 488 };
  const ACTIVE_STATES = new Set(['thinking', 'reading', 'coding', 'running', 'error']);
  const HUB_ORDER = ['live', 'files', 'queue'];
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

  const COPY_ICON = '<svg viewBox="0 0 16 16" width="11.5" height="11.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="4.5" width="8" height="9.5" rx="1.4"/><path d="M11 4.5V3.2A1.2 1.2 0 0 0 9.8 2H3.7A1.2 1.2 0 0 0 2.5 3.2v7.6A1.2 1.2 0 0 0 3.7 12H5"/></svg>';
  const CHECK_ICON = '<svg viewBox="0 0 16 16" width="11.5" height="11.5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3.2 8.4l3 3.1 6.6-6.8"/></svg>';

  const BRIDGE_TOKEN = document.querySelector('meta[name="stillwater-token"]')?.content || '';
  const HAS_NATIVE = Boolean(window.webkit?.messageHandlers?.overlay);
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
  let curView = initForm;
  let curHubTab = 'live'; // 'live' | 'files' | 'queue'
  let ovFpFilter = 'changed'; // 'changed' | 'commands'
  let userPinnedHubTab = false;
  let baseForm = initForm;
  let anchorX = 'right';
  let anchorY = 'bottom';
  let morphSeq = 0;
  let pendingCommitTimer = null;
  let pendingFrameReady = null;
  let autoRevealTimer = null;
  let lastAgentState = 'idle';
  let lastSizeKey = null;
  let lastOnTop = null;
  let lastStopId = null;
  let lastFeedKey = '';
  let lastFpKey = '';
  let lastPinsKey = '';
  let scratchSaveTimer = null;
  let feedbackTimer = null;
  let pollTimer = null;
  let polling = false;
  let relTimeTick = 0;
  let consecutiveFailures = 0;
  let lastTapAt = 0;

  // First paint instant without startup morph jump
  rootEl.classList.add('is-instant');
  rootEl.dataset.view = initForm;
  requestAnimationFrame(() => requestAnimationFrame(() => rootEl.classList.remove('is-instant')));

  // === NATIVE ANCHOR & ZERO-JANK FRAME SYNC CALLBACKS ===
  window.__onAnchorSync = (ax, ay) => {
    anchorX = ax === 'left' ? 'left' : 'right';
    anchorY = ay === 'top' ? 'top' : 'bottom';
    rootEl.dataset.anchorX = anchorX;
    rootEl.dataset.anchorY = anchorY;
  };

  window.__onFrameReady = (ax, ay, token) => {
    window.__onAnchorSync(ax, ay);
    if (pendingFrameReady && pendingFrameReady.token === token) {
      const fn = pendingFrameReady.run;
      pendingFrameReady = null;
      requestAnimationFrame(fn);
    }
  };

  window.__onOverlayMoved = (x, y) => {
    void postApi('/api/prefs', { desktopPos: { x, y } });
  };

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
    return lastSnap?.hook?.recentEvents?.length ? 'Hooks live' : '0 tokens';
  }

  function flashFeedback(msg, ms = 2000) {
    const el = $('hub-feedback');
    if (!el) return;
    el.textContent = msg;
    if (feedbackTimer) clearTimeout(feedbackTimer);
    feedbackTimer = setTimeout(() => { el.textContent = defaultHubHint(); }, ms);
  }

  // Fixed-HiDPI square pond canvas (NEVER reallocates or blinks during Pill <-> Drawer <-> Jewel morph!)
  const canvas = $('desktop-canvas');
  const pond = new window.StillwaterPond(canvas, {
    orbMode: 'maiden',
    fixedSize: 140,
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
    if (view === 'drawer') return { width: DRAWER_DIM.w, height: DRAWER_DIM.h, allowKey: curHubTab === 'queue' };
    return { width: PILL_DIM.w, height: PILL_DIM.h, allowKey: false };
  }

  // === ZERO-JANK 120Hz GPU SPRING MORPH ORCHESTRATOR ===
  function setView(nextView, persistForm = false, instant = false) {
    const prevView = curView;
    const prevDims = targetDimsFor(prevView);
    const nextDims = targetDimsFor(nextView);

    curView = nextView;
    if (nextView !== 'drawer') userPinnedHubTab = false;
    $('btn-drawer-toggle').setAttribute('aria-pressed', String(nextView === 'drawer'));
    $('btn-drawer-toggle').title = nextView === 'drawer' ? 'Collapse to Dynamic Pill' : 'Open Command Drawer';

    if (persistForm && (nextView === 'pill' || nextView === 'orb')) {
      baseForm = nextView;
      void postApi('/api/prefs', { desktopForm: nextView });
    }

    if (pendingCommitTimer) {
      clearTimeout(pendingCommitTimer);
      pendingCommitTimer = null;
    }
    pendingFrameReady = null;
    const seq = ++morphSeq;

    if (!HAS_NATIVE || instant || prevView === nextView) {
      if (instant) rootEl.classList.add('is-instant');
      rootEl.dataset.view = nextView;
      if (HAS_NATIVE) {
        postNative({ type: 'commitFrame', ...nextDims, anchorX, anchorY });
      }
      if (instant) {
        requestAnimationFrame(() => rootEl.classList.remove('is-instant'));
      }
      return;
    }

    const expanding = nextDims.width > prevDims.width || nextDims.height > prevDims.height;

    if (expanding) {
      // 1. Expand invisible OS frame to union bounding box (visible surface stays locked at anchor corner!)
      const unionW = Math.max(prevDims.width, nextDims.width);
      const unionH = Math.max(prevDims.height, nextDims.height);
      const tok = `m-${seq}`;
      const startExpand = () => {
        if (morphSeq !== seq) return;
        rootEl.dataset.view = nextView;
        if (unionW !== nextDims.width || unionH !== nextDims.height) {
          pendingCommitTimer = setTimeout(() => {
            if (morphSeq !== seq) return;
            postNative({ type: 'commitFrame', ...nextDims, anchorX, anchorY });
          }, 275);
        }
      };
      pendingFrameReady = { token: tok, run: startExpand };
      postNative({ type: 'prepareFrame', width: unionW, height: unionH, allowKey: nextDims.allowKey, anchorX, anchorY, token: tok });
      // Fallback if callback arrives asynchronously
      setTimeout(() => {
        if (pendingFrameReady && pendingFrameReady.token === tok) {
          pendingFrameReady = null;
          startExpand();
        }
      }, 36);
    } else {
      // 2. Collapse smoothly INSIDE stable OS frame first, then trim invisible OS frame cleanly after settle!
      if (nextDims.allowKey === false) postNative({ type: 'setKeyFocus', allowKey: false });
      rootEl.dataset.view = nextView;
      pendingCommitTimer = setTimeout(() => {
        if (morphSeq !== seq) return;
        postNative({ type: 'commitFrame', ...nextDims, anchorX, anchorY });
      }, 265);
    }
  }

  function setHubTab(tab, explicit = false) {
    const next = HUB_ORDER.includes(tab) ? tab : 'live';
    if (explicit) userPinnedHubTab = true;
    curHubTab = next;
    const idx = HUB_ORDER.indexOf(next);
    $('hub-section').dataset.hub = next;
    $('hub-tabs').style.setProperty('--hub-idx', String(idx));

    document.querySelectorAll('.hub-tab').forEach(b => {
      const on = b.dataset.hubTab === next;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-selected', String(on));
    });
    $('pane-live').hidden = next !== 'live';
    $('pane-files').hidden = next !== 'files';
    $('pane-queue').hidden = next !== 'queue';

    if (next === 'files') renderFootprint(true);

    // Zero OS window resize! Only toggle keyboard focus cleanly when entering/leaving Queue
    if (curView === 'drawer') {
      postNative({ type: 'setKeyFocus', allowKey: next === 'queue' });
      if (next === 'queue' && explicit) {
        requestAnimationFrame(() => $('scratch-input')?.focus());
      }
    }
  }

  // === DRAG + TAP + DOUBLE-CLICK ON TOP BAND ===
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
    $('drawer-focus-clock').textContent = formatMmSs(secFocus);
    $('btn-drawer-focus').textContent = focusRunning ? 'Pause' : (secFocus < (f?.totalSec || 1500) && secFocus > 0 ? 'Resume' : 'Start');
    const focusFrac = (f?.totalSec || 1500) > 0 ? Math.max(0, Math.min(1, secFocus / (f?.totalSec || 1500))) : 1;
    $('ov-focus-fill').style.width = `${(focusFrac * 100).toFixed(1)}%`;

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

  function renderLiveFeed(events) {
    const items = (events || []).slice(-4).reverse();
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
    const frag = document.createDocumentFragment();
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
      frag.appendChild(li);
    }
    list.appendChild(frag);
  }

  function renderFootprint(force = false) {
    const ctx = lastSnap?.context;
    const changed = (ctx?.files || []).filter(f => f.status !== 'read');
    const cmds = ctx?.commands || [];

    const fBadge = $('files-badge');
    const totalChanged = ctx?.fileCounts?.changed ?? changed.length;
    fBadge.hidden = totalChanged === 0;
    if (totalChanged > 0) fBadge.textContent = String(totalChanged);

    const rows = ovFpFilter === 'commands' ? cmds : changed;
    const key = `${ovFpFilter}::${rows.map(r => r.path ? `${r.path}:${r.status}:${r.count}` : `${r.summary}:${r.cmd}`).join('|')}`;
    if (!force && key === lastFpKey) return;
    lastFpKey = key;

    const list = $('ov-fp-list');
    list.textContent = '';
    if (!rows.length) {
      const li = document.createElement('li');
      li.className = 'live-empty';
      li.textContent = ovFpFilter === 'commands'
        ? 'No shell commands run in this session yet.'
        : 'Modified and created files appear here with 1-click path copy.';
      list.appendChild(li);
      return;
    }

    const frag = document.createDocumentFragment();
    if (ovFpFilter === 'commands') {
      for (const c of rows) {
        const li = document.createElement('li');
        li.className = 'ov-fp-row';
        const badge = document.createElement('span');
        badge.className = 'ov-fp-badge mono';
        badge.dataset.status = 'cmd';
        badge.textContent = '›';
        const meta = document.createElement('div');
        meta.className = 'ov-fp-meta';
        const name = document.createElement('span');
        name.className = 'ov-fp-name';
        name.textContent = c.summary || 'Shell command';
        const cmd = document.createElement('span');
        cmd.className = 'ov-fp-dir mono';
        cmd.textContent = c.cmd || '';
        meta.append(name, cmd);
        const btn = document.createElement('button');
        btn.className = 'ov-fp-copy';
        btn.type = 'button';
        btn.title = 'Copy command';
        btn.innerHTML = COPY_ICON;
        btn.addEventListener('click', () => {
          copyText(c.fullCmd || c.cmd, false);
          btn.classList.add('is-copied');
          btn.innerHTML = CHECK_ICON;
          setTimeout(() => { btn.classList.remove('is-copied'); btn.innerHTML = COPY_ICON; }, 1300);
        });
        li.append(badge, meta, btn);
        frag.appendChild(li);
      }
    } else {
      for (const f of rows) {
        const li = document.createElement('li');
        li.className = 'ov-fp-row';
        const badge = document.createElement('span');
        badge.className = 'ov-fp-badge mono';
        badge.dataset.status = f.status;
        badge.textContent = f.status === 'created' ? 'A' : 'M';
        const meta = document.createElement('div');
        meta.className = 'ov-fp-meta';
        const top = document.createElement('div');
        top.className = 'ov-fp-top';
        const name = document.createElement('span');
        name.className = 'ov-fp-name';
        name.textContent = f.name;
        name.title = f.path;
        top.appendChild(name);
        if (f.count > 1) {
          const cnt = document.createElement('span');
          cnt.className = 'ov-fp-cnt mono';
          cnt.textContent = `×${f.count}`;
          top.appendChild(cnt);
        }
        const dir = document.createElement('span');
        dir.className = 'ov-fp-dir mono';
        dir.textContent = f.dir || '/';
        meta.append(top, dir);
        const btn = document.createElement('button');
        btn.className = 'ov-fp-copy';
        btn.type = 'button';
        btn.title = `Copy path: ${f.path}`;
        btn.innerHTML = COPY_ICON;
        btn.addEventListener('click', () => {
          copyText(f.path, false);
          btn.classList.add('is-copied');
          btn.innerHTML = CHECK_ICON;
          setTimeout(() => { btn.classList.remove('is-copied'); btn.innerHTML = COPY_ICON; }, 1300);
        });
        li.append(badge, meta, btn);
        frag.appendChild(li);
      }
    }
    list.appendChild(frag);
  }

  function renderPins(pins) {
    const list = pins || [];
    const key = list.map(p => `${p.id}:${p.text}`).join(';;');
    if (key === lastPinsKey) return;
    lastPinsKey = key;
    const box = $('pin-list');
    box.textContent = '';
    if (!list.length) {
      box.hidden = true;
      return;
    }
    box.hidden = false;
    const frag = document.createDocumentFragment();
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
        copyBtn.textContent = 'Copied ✓';
        setTimeout(() => { copyBtn.textContent = pin.text; }, 1100);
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
      frag.appendChild(chip);
    }
    box.appendChild(frag);
  }

  function triggerCopyAndJump() {
    const txt = $('scratch-input').value.trim();
    if (!txt) {
      postNative({ type: 'focusApp' });
      return;
    }
    copyText(txt, true);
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
    const szKey = prefs?.desktopSize || 'medium';

    rootEl.dataset.state = state;
    rootEl.dataset.style = style;
    rootEl.dataset.ghost = String(Boolean(prefs?.desktopGhost));
    rootEl.style.setProperty('--orb-vis', `${ORB_VIS[szKey] || 116}px`);

    if (desiredForm !== baseForm) {
      baseForm = desiredForm;
      if (curView !== 'drawer') setView(desiredForm, false);
    }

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

    const turns = Number(context?.turns || 0);
    const editedCount = context?.fileCounts?.changed ?? 0;
    $('tile-ctx-val').textContent = `${pct.toFixed(1)}%`;
    $('tile-ctx-sub').textContent = pct >= 75
      ? 'Try /compact'
      : (context?.estTurnsLeft !== null && context?.estTurnsLeft !== undefined && context?.burnRatePerTurn > 0)
        ? `~${context.estTurnsLeft} steps left`
        : `${formatCompact(free)} free`;
    $('tile-cache-val').textContent = used > 0 && cacheVal > 0 ? `${cacheVal}%` : '—';
    $('tile-cache-sub').textContent = `${formatCompact(context?.totalCacheSaved || 0)} saved`;
    $('tile-files-val').textContent = `${editedCount} edited`;
    $('tile-files-sub').textContent = `${turns}t · ${context?.toolCalls || 0} tools`;

    const urgentCompact = pct >= 65 || (context?.estTurnsLeft !== null && context?.estTurnsLeft !== undefined && context.estTurnsLeft <= 5 && used > 120_000);
    $('btn-quick-compact').classList.toggle('is-urgent', urgentCompact);

    renderLiveFeed(hook?.recentEvents || []);
    renderFootprint(false);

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
    pond.setConfig({ lanternLit: prefs?.lanternLit ?? true, batteryGuard: false });

    if (prefs?.soundMaster === false && audio.enabled) {
      audio.setEnabled(false);
      $('btn-audio-toggle').setAttribute('aria-pressed', 'false');
      $('audio-lbl').textContent = 'Sound';
    }
    audio.setVolumes(prefs?.volumes || {});
    applyTheme();
    updateLiveClocksAndRing();

    if (lastSizeKey !== null && szKey !== lastSizeKey && curView === 'orb') {
      const sz = ORB_SIZES[szKey] || 160;
      postNative({ type: 'commitFrame', width: sz, height: sz, allowKey: false, anchorX, anchorY });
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
    setView(curView === 'drawer' ? 'pill' : 'drawer', false);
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

  $('tile-ctx').addEventListener('click', () => {
    copyText('/compact', false);
    const sub = $('tile-ctx-sub');
    const prev = sub.textContent;
    sub.textContent = 'Copied /compact ✓';
    setTimeout(() => { sub.textContent = prev; }, 1400);
  });

  $('tile-files').addEventListener('click', () => setHubTab('files', true));

  document.querySelectorAll('[data-hub-tab]').forEach(btn => {
    btn.addEventListener('click', () => setHubTab(btn.dataset.hubTab, true));
  });

  document.querySelectorAll('[data-ov-fp]').forEach(btn => {
    btn.addEventListener('click', () => {
      ovFpFilter = btn.dataset.ovFp;
      document.querySelectorAll('[data-ov-fp]').forEach(b => b.classList.toggle('is-on', b.dataset.ovFp === ovFpFilter));
      renderFootprint(true);
    });
  });

  $('btn-quick-compact').addEventListener('click', () => {
    copyText('/compact', true);
    flashFeedback('Copied /compact ✓');
    setView('pill', false);
  });

  $('btn-quick-handoff').addEventListener('click', () => {
    copyText(buildHandoffMarkdown(), false);
    const lbl = $('ov-handoff-lbl');
    lbl.textContent = 'Copied ✓';
    flashFeedback('Handoff copied ✓');
    setTimeout(() => { lbl.textContent = 'Copy Handoff'; }, 1500);
  });

  $('btn-paste-clip').addEventListener('click', () => {
    if (HAS_NATIVE) {
      postNative({ type: 'readClipboard' });
    } else if (navigator.clipboard?.readText) {
      navigator.clipboard.readText().then(t => window.__onClipboardRead(t)).catch(() => {});
    }
  });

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
    if (!txt) return;
    copyText(txt, false);
    const b = $('btn-copy-only');
    b.textContent = 'Copied ✓';
    setTimeout(() => { b.textContent = 'Copy'; }, 1200);
  });

  $('btn-pin-note').addEventListener('click', () => {
    const txt = $('scratch-input').value.trim();
    if (!txt) return;
    void postApi('/api/scratchpad', { action: 'pin', text: txt });
    $('scratch-input').value = '';
  });

  $('btn-drawer-focus').addEventListener('click', () => void postApi('/api/action', { kind: 'focus_toggle' }));
  document.querySelectorAll('[data-fmin]').forEach(btn => {
    btn.addEventListener('click', () => void postApi('/api/action', { kind: 'focus_set', minutes: Number(btn.dataset.fmin) || 25 }));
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
    void postApi('/api/prefs', { desktopGhost: !Boolean(lastSnap?.prefs?.desktopGhost) });
  });

  $('island-surface').addEventListener('contextmenu', e => {
    e.preventDefault();
    setView(curView === 'drawer' ? baseForm : 'drawer', false);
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
