/* Stillwater Torii v4.0.0 — Stillwater Studio Controller (Adaptive Poll + Rev Short-Circuit + Session Footprint) */
(() => {
  'use strict';

  const ACTIVE_STATES = new Set(['thinking', 'reading', 'coding', 'running']);
  const STATE_LABELS = {
    idle: 'Stillwater · Ready',
    thinking: 'Reflecting…',
    reading: 'Reading files…',
    coding: 'Crafting code…',
    running: 'Running task…',
    done: 'Task complete',
    error: 'Attention needed',
  };

  const COPY_ICON = '<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="4.5" width="8" height="9.5" rx="1.4"/><path d="M11 4.5V3.2A1.2 1.2 0 0 0 9.8 2H3.7A1.2 1.2 0 0 0 2.5 3.2v7.6A1.2 1.2 0 0 0 3.7 12H5"/></svg>';
  const CHECK_ICON = '<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3.2 8.4l3 3.1 6.6-6.8"/></svg>';

  const $ = id => document.getElementById(id);

  const audio = new window.ZenAudioEngine();
  let lastSnapshot = null;
  let lastRev = '';
  let lastConvId = '';
  let lastStopId = null;
  let lastFocusDoneId = null;
  let lastEventsKey = '';
  let lastSparkKey = '';
  let lastFootprintKey = '';
  let activeFpFilter = 'changed'; // 'changed' | 'read' | 'commands'
  let whisperTimer = null;
  let pollTimer = null;
  let polling = false;
  let lastReportedHostTheme = null;
  let relTimeTick = 0;

  const focus = {
    totalSec: 25 * 60,
    remainSec: 25 * 60,
    running: false,
    endsAt: null,
  };

  // === CLIPBOARD HELPER (modern API + sandboxed iframe execCommand fallback) ===
  async function copyTextSafe(text) {
    const clean = String(text || '');
    if (!clean) return false;
    if (navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(clean);
        return true;
      } catch {}
    }
    try {
      const ta = document.createElement('textarea');
      ta.value = clean;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }

  // === LUMINANCE-AWARE LIGHT / DARK SYNC FROM ANTIGRAVITY ===
  function parseColorLuminance(str) {
    if (!str) return null;
    const s = str.trim();
    let r, g, b;
    const hex = s.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
    if (hex) {
      let h = hex[1];
      if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
      r = parseInt(h.slice(0, 2), 16) / 255;
      g = parseInt(h.slice(2, 4), 16) / 255;
      b = parseInt(h.slice(4, 6), 16) / 255;
    } else {
      const rgb = s.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i);
      if (!rgb) return null;
      r = Number(rgb[1]) / 255;
      g = Number(rgb[2]) / 255;
      b = Number(rgb[3]) / 255;
    }
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }

  function detectHostDark() {
    const rootStyle = getComputedStyle(document.documentElement);
    const hostBg = rootStyle.getPropertyValue('--background').trim();
    const lum = parseColorLuminance(hostBg);
    if (lum !== null) return lum < 0.42;
    const dt = document.documentElement.getAttribute('data-theme');
    if (dt === 'dark') return true;
    if (dt === 'light') return false;
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  }

  function syncRootTheme() {
    const dark = detectHostDark();
    const target = dark ? 'dark' : 'light';
    if (document.documentElement.getAttribute('data-theme') !== target) {
      document.documentElement.setAttribute('data-theme', target);
    }
    if (target !== lastReportedHostTheme) {
      lastReportedHostTheme = target;
      void postApi('/api/prefs', { hostTheme: target });
    }
    syncPondMood();
  }

  function showWhisper(text) {
    if (!text || lastSnapshot?.prefs?.showWhispers === false) return;
    const el = $('whisper-bubble');
    $('whisper-text').textContent = text;
    el.hidden = false;
    if (whisperTimer) clearTimeout(whisperTimer);
    whisperTimer = setTimeout(() => { el.hidden = true; }, 4400);
  }

  $('whisper-bubble').addEventListener('click', () => {
    $('whisper-bubble').hidden = true;
    if (whisperTimer) clearTimeout(whisperTimer);
  });

  const pond = new window.StillwaterPond($('pond-canvas'), {
    onFeed() {
      if (audio.enabled) audio.playWaterDrop(0.16);
      void postApi('/api/action', { kind: 'feed' });
    },
    onPat() {
      if (audio.enabled) audio.playFurinChime(0.22);
      void postApi('/api/action', { kind: 'pat' });
    },
  });

  function syncPondMood() {
    const hostDark = document.documentElement.getAttribute('data-theme') === 'dark';
    const resolved = hostDark ? 'moonlit' : 'morning';
    pond.setMood(resolved);
    $('btn-lantern').title = resolved === 'morning' ? 'Toggle morning sunbeams' : 'Toggle stone lantern glow';
  }

  function currentConversationId() {
    const id = window.sidecar?.conversationId;
    if (typeof id === 'string' && id.length >= 8) return id;
    return new URLSearchParams(location.search).get('conversationId') || '';
  }

  async function apiFetch(path, body, queryParams = null) {
    const fetcher = window.sidecar?.fetch?.bind(window.sidecar) || window.fetch.bind(window);
    const conv = currentConversationId();
    let url = path;
    if (!body) {
      const qs = new URLSearchParams();
      if (conv) qs.set('conversationId', conv);
      if (queryParams) {
        for (const [k, v] of Object.entries(queryParams)) {
          if (v) qs.set(k, v);
        }
      }
      const qStr = qs.toString();
      if (qStr) url = `${path}?${qStr}`;
    }
    const init = body === undefined
      ? { method: 'GET' }
      : {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(conv ? { conversationId: conv, ...body } : body),
        };
    const res = await fetcher(url, init);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  }

  async function postApi(path, body) {
    try {
      const snap = await apiFetch(path, body);
      applySnapshot(snap);
    } catch {}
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

  // === SVG CONTEXT SPARKLINE RENDERER ===
  function renderSparkline(points) {
    const key = points.map(p => `${p.pct}${p.compacted ? 'c' : ''}`).join(',');
    if (key === lastSparkKey) return;
    lastSparkKey = key;

    const emptyEl = $('spark-empty');
    const areaEl = $('spark-area');
    const lineEl = $('spark-line');
    const dotEl = $('spark-dot');
    const compEl = $('spark-compacts');
    compEl.textContent = '';

    if (!points || points.length < 2) {
      emptyEl.hidden = false;
      areaEl.setAttribute('d', '');
      lineEl.setAttribute('d', '');
      dotEl.hidden = true;
      return;
    }

    emptyEl.hidden = true;
    const W = 280;
    const H = 54;
    const padY = 5;
    const usableH = H - padY * 2;
    const coords = points.map((pt, i) => {
      const x = (i / (points.length - 1)) * (W - 8) + 4;
      const clamped = Math.max(0, Math.min(100, Number(pt.pct) || 0));
      const y = H - padY - (clamped / 100) * usableH;
      return { x, y, compacted: Boolean(pt.compacted) };
    });

    // Smooth monotonic quadratic path
    let d = `M ${coords[0].x.toFixed(1)} ${coords[0].y.toFixed(1)}`;
    for (let i = 1; i < coords.length; i++) {
      const prev = coords[i - 1];
      const cur = coords[i];
      const midX = ((prev.x + cur.x) * 0.5).toFixed(1);
      d += ` Q ${prev.x.toFixed(1)} ${prev.y.toFixed(1)} ${midX} ${((prev.y + cur.y) * 0.5).toFixed(1)}`;
    }
    const last = coords[coords.length - 1];
    d += ` L ${last.x.toFixed(1)} ${last.y.toFixed(1)}`;

    lineEl.setAttribute('d', d);
    areaEl.setAttribute('d', `${d} L ${last.x.toFixed(1)} ${H} L ${coords[0].x.toFixed(1)} ${H} Z`);
    dotEl.setAttribute('cx', last.x.toFixed(1));
    dotEl.setAttribute('cy', last.y.toFixed(1));
    dotEl.hidden = false;

    const NS = 'http://www.w3.org/2000/svg';
    for (const c of coords) {
      if (!c.compacted) continue;
      const ln = document.createElementNS(NS, 'line');
      ln.setAttribute('x1', c.x.toFixed(1));
      ln.setAttribute('x2', c.x.toFixed(1));
      ln.setAttribute('y1', '2');
      ln.setAttribute('y2', String(H - 2));
      ln.setAttribute('class', 'spark-compact-line');
      compEl.appendChild(ln);
    }
  }

  // === SESSION FOOTPRINT RENDERER (FILES & COMMANDS) ===
  function renderFootprint(force = false) {
    const ctx = lastSnapshot?.context;
    const files = ctx?.files || [];
    const cmds = ctx?.commands || [];

    const changed = files.filter(f => f.status !== 'read');
    const reads = files.filter(f => f.status === 'read');
    $('cnt-changed').textContent = String(changed.length);
    $('cnt-read').textContent = String(reads.length);
    $('cnt-cmds').textContent = String(cmds.length);

    const navBadge = $('nav-files-badge');
    navBadge.hidden = changed.length === 0;
    if (changed.length > 0) navBadge.textContent = String(changed.length);

    const rows = activeFpFilter === 'changed' ? changed : activeFpFilter === 'read' ? reads : cmds;
    const key = `${activeFpFilter}::${rows.map(r => r.path ? `${r.path}:${r.status}:${r.count}` : `${r.summary}:${r.cmd}`).join('|')}`;
    if (!force && key === lastFootprintKey) return;
    lastFootprintKey = key;

    const list = $('footprint-list');
    list.textContent = '';

    if (!rows.length) {
      const li = document.createElement('li');
      li.className = 'empty-note';
      li.textContent = activeFpFilter === 'changed'
        ? 'No files modified or created in this session yet.'
        : activeFpFilter === 'read'
          ? 'No read-only files inspected yet.'
          : 'No terminal commands run in this session yet.';
      list.appendChild(li);
      return;
    }

    const frag = document.createDocumentFragment();
    if (activeFpFilter === 'commands') {
      for (const c of rows) {
        const li = document.createElement('li');
        li.className = 'fp-row';
        const badge = document.createElement('span');
        badge.className = 'fp-badge mono';
        badge.dataset.status = 'cmd';
        badge.textContent = '›';

        const meta = document.createElement('div');
        meta.className = 'fp-meta';
        const name = document.createElement('span');
        name.className = 'fp-name';
        name.textContent = c.summary || 'Shell command';
        const cmd = document.createElement('span');
        cmd.className = 'fp-dir mono';
        cmd.textContent = c.cmd || '';
        cmd.title = c.fullCmd || c.cmd || '';
        meta.append(name, cmd);

        const copyBtn = document.createElement('button');
        copyBtn.className = 'fp-copy';
        copyBtn.type = 'button';
        copyBtn.title = 'Copy command';
        copyBtn.innerHTML = COPY_ICON;
        copyBtn.addEventListener('click', async () => {
          await copyTextSafe(c.fullCmd || c.cmd);
          copyBtn.classList.add('is-copied');
          copyBtn.innerHTML = CHECK_ICON;
          setTimeout(() => {
            copyBtn.classList.remove('is-copied');
            copyBtn.innerHTML = COPY_ICON;
          }, 1400);
        });

        li.append(badge, meta, copyBtn);
        frag.appendChild(li);
      }
    } else {
      for (const f of rows) {
        const li = document.createElement('li');
        li.className = 'fp-row';
        const badge = document.createElement('span');
        badge.className = 'fp-badge mono';
        badge.dataset.status = f.status;
        badge.textContent = f.status === 'created' ? 'A' : f.status === 'modified' ? 'M' : 'R';
        badge.title = f.status;

        const meta = document.createElement('div');
        meta.className = 'fp-meta';
        const nameRow = document.createElement('div');
        nameRow.className = 'fp-name-row';
        const name = document.createElement('span');
        name.className = 'fp-name';
        name.textContent = f.name;
        name.title = f.path;
        nameRow.appendChild(name);
        if (f.count > 1) {
          const cnt = document.createElement('span');
          cnt.className = 'fp-count mono';
          cnt.textContent = `×${f.count}`;
          nameRow.appendChild(cnt);
        }
        const dir = document.createElement('span');
        dir.className = 'fp-dir mono';
        dir.textContent = f.dir || '/';
        dir.title = f.path;
        meta.append(nameRow, dir);

        const copyBtn = document.createElement('button');
        copyBtn.className = 'fp-copy';
        copyBtn.type = 'button';
        copyBtn.title = `Copy path: ${f.path}`;
        copyBtn.innerHTML = COPY_ICON;
        copyBtn.addEventListener('click', async () => {
          await copyTextSafe(f.path);
          copyBtn.classList.add('is-copied');
          copyBtn.innerHTML = CHECK_ICON;
          setTimeout(() => {
            copyBtn.classList.remove('is-copied');
            copyBtn.innerHTML = COPY_ICON;
          }, 1400);
        });

        li.append(badge, meta, copyBtn);
        frag.appendChild(li);
      }
    }
    list.appendChild(frag);
  }

  // === LIVE CLOCKS, WATERLINE & FOCUS TIMER ===
  function renderFocusAndClocks() {
    let sec = focus.remainSec;
    if (focus.running && focus.endsAt) {
      sec = Math.max(0, Math.ceil((focus.endsAt - Date.now()) / 1000));
    }
    $('focus-clock').textContent = formatMmSs(sec);
    const frac = focus.totalSec > 0 ? Math.max(0, Math.min(1, sec / focus.totalSec)) : 1;
    $('focus-bar-fill').style.width = `${(frac * 100).toFixed(1)}%`;
    document.querySelector('.focus-card')?.classList.toggle('is-running', focus.running);
    $('btn-focus-toggle').textContent = focus.running ? 'Pause' : (sec < focus.totalSec && sec > 0 ? 'Resume' : 'Start');
    $('focus-status').textContent = focus.running ? 'Focusing' : (sec === 0 ? 'Complete' : 'Ready');

    const curMins = Math.round(focus.totalSec / 60);
    document.querySelectorAll('[data-mins]').forEach(b => {
      b.classList.toggle('is-on', Number(b.dataset.mins) === curMins);
    });

    // Update top-right live stopwatch chip & 2px Living Context Waterline
    const root = $('studio-root');
    const clockEl = $('stage-clock');
    const turn = lastSnapshot?.turn;
    const pct = Math.max(0, Math.min(100, Number(lastSnapshot?.context?.usedPercent || 0)));

    if (turn?.active && turn?.startedAt) {
      const elapsed = Math.max(0, Math.floor((Date.now() - turn.startedAt) / 1000));
      clockEl.textContent = formatMmSs(elapsed);
      clockEl.hidden = false;
      $('hook-badge').textContent = `Live · ${formatMmSs(elapsed)}`;
    } else if (focus.running) {
      clockEl.textContent = formatMmSs(sec);
      clockEl.hidden = false;
    } else {
      clockEl.hidden = true;
    }

    if (focus.running) {
      root.dataset.ctxTier = 'focus';
      $('waterline-fill').style.width = `${Math.max(2, Math.round(frac * 100))}%`;
    } else {
      root.dataset.ctxTier = pct >= 82 ? 'high' : pct >= 65 ? 'warm' : 'calm';
      $('waterline-fill').style.width = `${Math.max(2, Math.round(pct))}%`;
    }
  }

  function applySnapshot(snap) {
    if (!snap || snap.unchanged) return;
    lastSnapshot = snap;
    if (snap.rev) lastRev = snap.rev;
    const { hook, context, prefs } = snap;

    // 1. Live Agent Status Pill + Pond Choreography
    const state = hook?.state || 'idle';
    const pill = $('status-pill');
    pill.dataset.state = state;
    if (ACTIVE_STATES.has(state) && hook?.actionLabel) {
      $('status-label').textContent = hook.actionLabel;
    } else {
      $('status-label').textContent = STATE_LABELS[state] || 'Stillwater · Ready';
    }

    pond.setAgentState(state);
    pond.setConfig({
      lanternLit: prefs.lanternLit,
      batteryGuard: prefs.batteryGuard,
    });
    syncPondMood();
    if (snap.whisper) showWhisper(snap.whisper);

    // Completion Bamboo Chime on new clean Stop event (never false-chime when switching chats!)
    if (hook?.lastStopEventId && hook.lastStopEventId !== lastStopId) {
      const wasInit = lastStopId !== null;
      lastStopId = hook.lastStopEventId;
      if (wasInit && state === 'done' && !hook.otherChatActive) {
        if (prefs.completionChime) audio.playBambooKnock();
        showWhisper('All clear. Well crafted.');
      }
    }

    // 2. Focus Timer Sync
    if (snap.focus) {
      focus.totalSec = snap.focus.totalSec;
      focus.remainSec = snap.focus.remainSec;
      focus.running = Boolean(snap.focus.running);
      focus.endsAt = snap.focus.endsAt || null;
      if (snap.focus.completedEventId && snap.focus.completedEventId !== lastFocusDoneId) {
        const wasInit = lastFocusDoneId !== null;
        lastFocusDoneId = snap.focus.completedEventId;
        if (wasInit) {
          audio.playBambooKnock();
          pond.setAgentState('done');
          showWhisper('Focus session complete.');
        }
      }
    }

    // 3. Context Horizon + Sparkline + Burn-Rate Forecast
    const pct = Number(context.usedPercent || 0);
    const used = Number(context.usedTokens || 0);
    const lim = Number(context.limitTokens || 512_000);
    const free = Math.max(0, lim - used);
    $('ctx-pct').textContent = `${pct.toFixed(1)}%`;
    $('ctx-model').textContent = context.model || 'Antigravity';
    $('ctx-window').textContent = `${formatCompact(used)} / ${formatCompact(lim)} · ${formatCompact(free)} free`;

    const burn = Number(context.burnRatePerTurn || 0);
    $('ctx-burn').textContent = burn > 0 ? `+${formatCompact(burn)}/step` : '0 token cost';

    const actionBtn = $('horizon-action');
    const actionLbl = $('horizon-action-lbl');
    const lowSteps = context.estTurnsLeft !== null && context.estTurnsLeft !== undefined && context.estTurnsLeft <= 5 && used > 120_000;
    const urgent = pct >= 75 || lowSteps;
    actionBtn.classList.toggle('is-urgent', urgent);
    if (!actionBtn.dataset.flashing) {
      if (pct >= 75) {
        actionLbl.textContent = 'Copy /compact';
      } else if (lowSteps) {
        actionLbl.textContent = `~${context.estTurnsLeft} left · /compact`;
      } else if (context.estTurnsLeft !== null && context.estTurnsLeft !== undefined && burn > 0) {
        actionLbl.textContent = `~${context.estTurnsLeft} steps left`;
      } else {
        actionLbl.textContent = 'Copy /compact';
      }
    }

    renderSparkline(context.sparkline || []);

    const cacheVal = context.cacheHitPercent > 0 ? context.cacheHitPercent : (context.avgCacheHitPercent || 0);
    $('tile-cache').textContent = used > 0 && cacheVal > 0 ? `${cacheVal}%` : '—';
    $('tile-cache-saved').textContent = `${formatCompact(context.totalCacheSaved || 0)} saved`;
    $('tile-output').textContent = formatCompact(context.totalOutputTokens || context.outputTokens || 0);
    const turns = context.turns || 0;
    $('tile-turns').textContent = context.compactions > 0
      ? `${turns}t · ${context.compactions} cmp`
      : `${turns} ${turns === 1 ? 'turn' : 'turns'}`;
    $('tile-tools').textContent = String(context.toolCalls || 0);
    const fc = context.fileCounts?.changed || 0;
    $('tile-files-sub').textContent = `${fc} edited`;

    // 4. Live Activity Stream (zero-noise diff-guarded)
    const events = hook?.recentEvents || [];
    if (!snap.turn?.active) {
      $('hook-badge').textContent = hook?.isPreview ? 'Preview' : events.length ? 'Hooks live' : 'Hooks ready';
    }
    const topEvents = [...events].reverse().slice(0, 5);
    const evKey = topEvents.map(e => `${e.label}|${e.kind}|${e.at}`).join(';;');
    if (evKey !== lastEventsKey) {
      lastEventsKey = evKey;
      const list = $('activity-list');
      list.textContent = '';
      if (!topEvents.length) {
        const li = document.createElement('li');
        li.className = 'empty-note';
        li.textContent = 'Pond responds automatically as Antigravity thinks, reads, edits, and runs commands.';
        list.appendChild(li);
      } else {
        const frag = document.createDocumentFragment();
        for (const ev of topEvents) {
          const li = document.createElement('li');
          li.className = 'activity-item';
          const dot = document.createElement('span');
          dot.className = 'act-dot';
          dot.dataset.kind = ev.kind || 'idle';
          const lbl = document.createElement('span');
          lbl.className = 'act-lbl';
          lbl.textContent = ev.label;
          const tm = document.createElement('span');
          tm.className = 'act-time mono';
          tm.dataset.ts = String(ev.at || '');
          tm.textContent = formatRelTime(ev.at);
          li.append(dot, lbl, tm);
          frag.appendChild(li);
        }
        list.appendChild(frag);
      }
    }

    // 5. Session Footprint (Files & Commands)
    renderFootprint(false);

    // 6. Floating Companion & Sanctuary Controls
    const dRun = Boolean(snap.desktop?.running);
    const dSup = snap.desktop?.supported !== false;
    $('btn-desktop-quick').hidden = !dSup;
    $('btn-desktop-quick').setAttribute('aria-pressed', String(dRun));
    $('desktop-card').hidden = !dSup;
    $('desktop-badge').textContent = dRun ? 'Floating' : 'Off';
    $('btn-desktop-launch').textContent = dRun ? 'Hide Floating Companion' : 'Launch Floating Companion';
    $('pref-desktop-ontop').checked = prefs.desktopAlwaysOnTop !== false;
    $('pref-desktop-reveal').checked = prefs.desktopAutoReveal !== false;
    document.querySelectorAll('[data-dform]').forEach(b => {
      b.classList.toggle('is-on', b.dataset.dform === (prefs.desktopForm || 'pill'));
    });
    document.querySelectorAll('[data-dstyle]').forEach(b => {
      b.classList.toggle('is-on', b.dataset.dstyle === (prefs.desktopStyle || 'maiden'));
    });
    document.querySelectorAll('[data-dsize]').forEach(b => {
      b.classList.toggle('is-on', b.dataset.dsize === (prefs.desktopSize || 'medium'));
    });

    $('btn-lantern').setAttribute('aria-pressed', String(Boolean(prefs.lanternLit)));
    $('pref-whispers').checked = Boolean(prefs.showWhispers);
    $('pref-battery').checked = Boolean(prefs.batteryGuard);
    $('pref-chime').checked = Boolean(prefs.completionChime);

    // Prevent double WebAudio playback if Floating Companion took audio ownership or muted sound
    if ((prefs.soundMaster === false || (prefs.soundOwner && prefs.soundOwner !== 'sidepane')) && audio.enabled) {
      setSoundUi(false, false);
    }
    audio.setVolumes(prefs.volumes || {});
    for (const [k, v] of Object.entries(prefs.volumes || {})) {
      const p = Math.round(v * 100);
      const slider = document.querySelector(`input[data-vol="${k}"]`);
      const label = document.querySelector(`[data-vol-val="${k}"]`);
      if (slider && document.activeElement !== slider) slider.value = String(p);
      if (label) label.textContent = `${p}%`;
    }

    renderFocusAndClocks();
  }

  // === TAB SWITCHING ===
  document.querySelectorAll('.nav-tab').forEach(btn => {
    btn.addEventListener('click', () => {
      const tab = btn.dataset.tab;
      document.querySelectorAll('.nav-tab').forEach(b => {
        const active = b.dataset.tab === tab;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-selected', String(active));
      });
      document.querySelectorAll('.tab-panel').forEach(p => {
        p.hidden = p.dataset.panel !== tab;
      });
    });
  });

  // === FOOTPRINT FILTER & 1-CLICK SESSION HANDOFF ===
  document.querySelectorAll('[data-fp]').forEach(btn => {
    btn.addEventListener('click', () => {
      activeFpFilter = btn.dataset.fp;
      document.querySelectorAll('[data-fp]').forEach(b => {
        b.classList.toggle('is-on', b.dataset.fp === activeFpFilter);
      });
      renderFootprint(true);
    });
  });

  $('btn-copy-handoff').addEventListener('click', async () => {
    const ctx = lastSnapshot?.context || {};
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
        const tag = f.status === 'created' ? 'A' : 'M';
        lines.push(`- [${tag}] \`${f.path}\`${f.count > 1 ? ` (×${f.count})` : ''}`);
      }
    }
    if (cmds.length) {
      lines.push('', '### Recent Commands');
      for (const c of cmds) {
        lines.push(`- \`${c.cmd}\``);
      }
    }
    await copyTextSafe(lines.join('\n'));
    const lbl = $('handoff-lbl');
    lbl.textContent = 'Copied ✓';
    setTimeout(() => { lbl.textContent = 'Handoff'; }, 1600);
  });

  // === HORIZON 1-CLICK /compact COPY ===
  $('horizon-action').addEventListener('click', async () => {
    await copyTextSafe('/compact');
    const btn = $('horizon-action');
    const lbl = $('horizon-action-lbl');
    const prev = lbl.textContent;
    btn.dataset.flashing = '1';
    lbl.textContent = 'Copied /compact ✓';
    setTimeout(() => {
      delete btn.dataset.flashing;
      lbl.textContent = prev;
    }, 1600);
  });

  // === QUICK ACTIONS & SANCTUARY CONTROLS ===
  $('btn-desktop-quick').addEventListener('click', () => void postApi('/api/desktop', { action: 'toggle' }));
  $('btn-desktop-launch').addEventListener('click', () => void postApi('/api/desktop', { action: 'toggle' }));
  document.querySelectorAll('[data-dform]').forEach(btn => {
    btn.addEventListener('click', () => void postApi('/api/prefs', { desktopForm: btn.dataset.dform }));
  });
  document.querySelectorAll('[data-dstyle]').forEach(btn => {
    btn.addEventListener('click', () => void postApi('/api/prefs', { desktopStyle: btn.dataset.dstyle }));
  });
  document.querySelectorAll('[data-dsize]').forEach(btn => {
    btn.addEventListener('click', () => void postApi('/api/prefs', { desktopSize: btn.dataset.dsize }));
  });
  $('pref-desktop-reveal').addEventListener('change', e => void postApi('/api/prefs', { desktopAutoReveal: e.target.checked }));
  $('pref-desktop-ontop').addEventListener('change', e => void postApi('/api/prefs', { desktopAlwaysOnTop: e.target.checked }));

  $('btn-lantern').addEventListener('click', () => {
    const cur = lastSnapshot?.prefs?.lanternLit ?? true;
    void postApi('/api/prefs', { lanternLit: !cur });
  });

  function setSoundUi(on, persist = true) {
    audio.setEnabled(on);
    $('sound-master-toggle').checked = on;
    $('btn-sound-quick').setAttribute('aria-pressed', String(on));
    $('icon-sound-on').hidden = !on;
    $('icon-sound-off').hidden = on;
    if (persist) void postApi('/api/prefs', { soundMaster: Boolean(on), soundOwner: on ? 'sidepane' : null });
  }

  $('btn-sound-quick').addEventListener('click', () => setSoundUi(!audio.enabled));
  $('sound-master-toggle').addEventListener('change', e => setSoundUi(e.target.checked));

  document.querySelectorAll('input[data-vol]').forEach(inp => {
    inp.addEventListener('input', () => {
      const k = inp.dataset.vol;
      const p = Number(inp.value);
      const label = document.querySelector(`[data-vol-val="${k}"]`);
      if (label) label.textContent = `${p}%`;
      audio.setVolumes({ [k]: p / 100 });
    });
    inp.addEventListener('change', () => {
      void postApi('/api/prefs', { volumes: { [inp.dataset.vol]: Number(inp.value) / 100 } });
    });
  });

  $('btn-test-chime').addEventListener('click', () => audio.playFurinChime());
  $('btn-test-bamboo').addEventListener('click', () => audio.playBambooKnock());

  $('pref-whispers').addEventListener('change', e => void postApi('/api/prefs', { showWhispers: e.target.checked }));
  $('pref-battery').addEventListener('change', e => void postApi('/api/prefs', { batteryGuard: e.target.checked }));
  $('pref-chime').addEventListener('change', e => void postApi('/api/prefs', { completionChime: e.target.checked }));

  $('btn-focus-toggle').addEventListener('click', () => void postApi('/api/action', { kind: 'focus_toggle' }));
  $('btn-focus-reset').addEventListener('click', () => void postApi('/api/action', { kind: 'focus_reset' }));
  document.querySelectorAll('[data-mins]').forEach(btn => {
    btn.addEventListener('click', () => void postApi('/api/action', { kind: 'focus_set', minutes: Number(btn.dataset.mins) || 25 }));
  });

  // === LOCAL 1s CLOCK TICKER + IN-PLACE RELATIVE TIME REFRESH ===
  setInterval(() => {
    if (document.hidden) return;
    if (focus.running || lastSnapshot?.turn?.active) {
      renderFocusAndClocks();
    }
    relTimeTick++;
    if (relTimeTick % 5 === 0) {
      document.querySelectorAll('.act-time[data-ts]').forEach(el => {
        const ts = Number(el.dataset.ts);
        if (ts) el.textContent = formatRelTime(ts);
      });
    }
  }, 1000);

  // === ADAPTIVE POLLING WITH REV SHORT-CIRCUIT (800ms ACTIVE / 2400ms CALM / PAUSED HIDDEN) ===
  function scheduleNextPoll() {
    if (pollTimer) clearTimeout(pollTimer);
    if (document.hidden) return;
    const isActive = ACTIVE_STATES.has(lastSnapshot?.hook?.state);
    pollTimer = setTimeout(() => void poll(), isActive ? 800 : 2400);
  }

  async function poll() {
    if (document.hidden || polling) return;
    polling = true;
    syncRootTheme();
    try {
      const curConv = currentConversationId();
      if (curConv !== lastConvId) {
        lastConvId = curConv;
        lastRev = ''; // Force immediate fresh snapshot when switching chats!
      }
      const snap = await apiFetch('/api/state', undefined, lastRev ? { since: lastRev } : null);
      if (snap && !snap.unchanged) applySnapshot(snap);
    } catch {
      // Ignore transient sidecar restart
    } finally {
      polling = false;
      scheduleNextPoll();
    }
  }

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) void poll();
    else if (pollTimer) { clearTimeout(pollTimer); pollTimer = null; }
  });

  new MutationObserver(() => syncRootTheme()).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme', 'style', 'class'],
  });
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', syncRootTheme);

  syncRootTheme();
  renderFocusAndClocks();
  void poll();
})();
