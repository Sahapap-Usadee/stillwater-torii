/* Stillwater Sanctuary v0.4.0 — Client Controller (Luminance-Aware Theme + Synced Focus Timer) */
(() => {
  'use strict';

  const STATE_LABELS = {
    idle: 'Stillwater · Idle',
    thinking: 'Reflecting…',
    reading: 'Reading scrolls…',
    coding: 'Crafting code…',
    running: 'Running task…',
    done: 'Task complete',
    error: 'Attention needed',
  };

  const WEATHER_ORDER = ['auto', 'morning', 'moonlit'];
  const WEATHER_LABELS = {
    auto: 'Auto',
    morning: 'Light',
    moonlit: 'Dark',
  };

  const $ = id => document.getElementById(id);

  const audio = new window.ZenAudioEngine();
  let lastSnapshot = null;
  let lastStopId = null;
  let lastFocusDoneId = null;
  let hasInteracted = false;
  let whisperTimer = null;
  let vesselPhase = 0;

  // Client mirror of server-synced Incense Focus Timer (ticks smoothly at 1s locally too)
  const focus = {
    totalSec: 25 * 60,
    remainSec: 25 * 60,
    running: false,
    endsAt: null,
  };

  // Detect host Light/Dark accurately even when Antigravity's theme differs from macOS system appearance!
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

  let lastReportedHostTheme = null;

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
      if (!hasInteracted) {
        hasInteracted = true;
        $('pond-hint')?.classList.add('is-faded');
      }
      if (audio.enabled) audio.playWaterDrop(0.16);
      void postApi('/api/action', { kind: 'feed' });
    },
    onPat() {
      if (!hasInteracted) {
        hasInteracted = true;
        $('pond-hint')?.classList.add('is-faded');
      }
      if (audio.enabled) audio.playFurinChime(0.22);
      void postApi('/api/action', { kind: 'pat' });
    },
  });

  function syncPondMood() {
    const rawWeather = lastSnapshot?.prefs?.weather || 'auto';
    const prefWeather = ['auto', 'morning', 'moonlit'].includes(rawWeather) ? rawWeather : 'auto';
    const hostDark = document.documentElement.getAttribute('data-theme') === 'dark';
    const resolved = prefWeather === 'auto' ? (hostDark ? 'moonlit' : 'morning') : prefWeather;
    pond.setMood(resolved);
    $('weather-label').textContent = WEATHER_LABELS[prefWeather] || 'Auto';
    $('btn-lantern').title = resolved === 'morning' ? 'Toggle morning sunbeams' : 'Toggle stone lantern glow';
  }

  function currentConversationId() {
    const id = window.sidecar?.conversationId;
    if (typeof id === 'string' && id.length >= 8) return id;
    return new URLSearchParams(location.search).get('conversationId') || '';
  }

  async function apiFetch(path, body) {
    const fetcher = window.sidecar?.fetch?.bind(window.sidecar) || window.fetch.bind(window);
    const conv = currentConversationId();
    const url = conv && !body ? `${path}?conversationId=${encodeURIComponent(conv)}` : path;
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
    } catch {
      // Keep UI calm if sidecar restarts briefly
    }
  }

  function formatCompact(n) {
    if (!Number.isFinite(n) || n <= 0) return '0';
    if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
    if (n >= 1000) return `${(n / 1000).toFixed(n >= 100_000 ? 0 : 1)}k`;
    return String(Math.round(n));
  }

  function formatRelTime(ts) {
    if (!ts) return '';
    const s = Math.max(0, Math.round((Date.now() - ts) / 1000));
    if (s < 5) return 'now';
    if (s < 60) return `${s}s`;
    const m = Math.round(s / 60);
    return m < 60 ? `${m}m` : `${Math.round(m / 60)}h`;
  }

  function updateVesselGraphic(pct) {
    const clamped = Math.max(3, Math.min(98, pct));
    const waterY = 86 - (clamped / 100) * 72;
    vesselPhase += 0.45;
    const a1 = 2.6;
    const a2 = 2.0;
    const y1 = waterY + Math.sin(vesselPhase) * a1;
    const y2 = waterY + Math.cos(vesselPhase + 1.4) * a1;
    const b1 = waterY + Math.cos(vesselPhase * 0.8 + 0.9) * a2;
    const b2 = waterY + Math.sin(vesselPhase * 0.8 + 2.2) * a2;

    $('vessel-wave-front').setAttribute(
      'd',
      `M0 ${waterY.toFixed(1)} Q22 ${y1.toFixed(1)} 44 ${waterY.toFixed(1)} T88 ${y2.toFixed(1)} L88 96 L0 96 Z`
    );
    $('vessel-wave-back').setAttribute(
      'd',
      `M0 ${(waterY - 2).toFixed(1)} Q22 ${b1.toFixed(1)} 44 ${(waterY - 2).toFixed(1)} T88 ${b2.toFixed(1)} L88 96 L0 96 Z`
    );
  }

  function renderFocus() {
    let sec = focus.remainSec;
    if (focus.running && focus.endsAt) {
      sec = Math.max(0, Math.ceil((focus.endsAt - Date.now()) / 1000));
    }
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    $('focus-clock').textContent = `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    const frac = focus.totalSec > 0 ? sec / focus.totalSec : 1;
    const tipX = 40 + 186 * frac;
    $('incense-stick').setAttribute('x2', tipX.toFixed(1));
    $('incense-ember').setAttribute('cx', tipX.toFixed(1));
    $('incense-halo').setAttribute('cx', tipX.toFixed(1));
    $('incense-halo').setAttribute('opacity', focus.running ? '0.45' : '0.16');
    $('incense-smoke').setAttribute('d', `M${tipX.toFixed(1)} 27 Q${(tipX + 5).toFixed(1)} 19 ${(tipX - 2).toFixed(1)} 12 T${(tipX + 2).toFixed(1)} 2`);
    $('incense-smoke').setAttribute('opacity', focus.running ? '0.68' : '0');
    $('btn-focus-toggle').textContent = focus.running ? 'Pause' : (sec < focus.totalSec && sec > 0 ? 'Resume' : 'Start Focus');
    $('focus-status').textContent = focus.running ? 'Focusing' : (sec === 0 ? 'Complete' : 'Ready');
    const curMins = Math.round(focus.totalSec / 60);
    document.querySelectorAll('[data-mins]').forEach(b => {
      b.classList.toggle('is-selected', Number(b.dataset.mins) === curMins);
    });
  }

  function applySnapshot(snap) {
    if (!snap) return;
    lastSnapshot = snap;
    const { hook, context, prefs, unlocks } = snap;

    // 1. Live Agent State Pill & Pond choreography
    const state = hook?.state || 'idle';
    const pill = $('status-pill');
    pill.dataset.state = state;
    const toolSuffix = hook?.tool && ['reading', 'coding', 'running'].includes(state)
      ? ` · ${hook.tool.replace(/_/g, ' ')}`
      : '';
    $('status-label').textContent = (STATE_LABELS[state] || 'Stillwater') + toolSuffix;

    pond.setAgentState(state);
    pond.setConfig({
      lanternLit: prefs.lanternLit,
      showMaiden: prefs.showMaiden,
      batteryGuard: prefs.batteryGuard,
      unlocks,
    });
    syncPondMood();
    if (snap.whisper) showWhisper(snap.whisper);

    // Completion Bamboo Chime on new clean Stop event
    if (hook?.lastStopEventId && hook.lastStopEventId !== lastStopId) {
      const wasInit = lastStopId !== null;
      lastStopId = hook.lastStopEventId;
      if (wasInit && state === 'done') {
        if (prefs.completionChime) audio.playBambooKnock();
        showWhisper('All clear. Well crafted.');
      }
    }

    // Sync shared Incense Focus Timer from sidecar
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
          showWhisper('Incense complete. Well focused.');
        }
      }
      renderFocus();
    }

    // 2. Context Vessel
    $('ctx-model').textContent = `${context.model || 'Antigravity'} · 0 token overhead`;
    $('ctx-pct').textContent = `${Number(context.usedPercent || 0).toFixed(1)}%`;
    $('ctx-tokens').textContent = `${formatCompact(context.usedTokens)} / ${formatCompact(context.limitTokens)}`;
    const cacheVal = context.cacheHitPercent > 0 ? context.cacheHitPercent : (context.avgCacheHitPercent || 0);
    $('ctx-cache').textContent = context.usedTokens > 0 && cacheVal > 0 ? `${cacheVal}%` : '—';
    $('ctx-turns').textContent = `${context.turns || 0} · ${context.toolCalls || 0}`;
    const free = Math.max(0, (context.limitTokens || 512_000) - (context.usedTokens || 0));
    $('ctx-free').textContent = formatCompact(free);
    updateVesselGraphic(context.usedPercent || 0);

    // 3. Activity list
    const list = $('activity-list');
    const events = hook?.recentEvents || [];
    $('hook-badge').textContent = hook?.isPreview ? 'Preview' : events.length ? 'Live hooks' : 'Hooks ready';
    list.textContent = '';
    if (!events.length) {
      const li = document.createElement('li');
      li.className = 'activity-empty';
      li.textContent = 'Pond responds automatically as Antigravity thinks, reads, codes, and finishes.';
      list.appendChild(li);
    } else {
      for (const ev of [...events].reverse().slice(0, 3)) {
        const li = document.createElement('li');
        li.className = 'activity-item';
        const span = document.createElement('span');
        span.textContent = ev.label;
        const tm = document.createElement('span');
        tm.className = 'activity-time mono';
        tm.textContent = formatRelTime(ev.at);
        li.append(span, tm);
        list.appendChild(li);
      }
    }

    // 4. Quick controls & Sound sliders
    const dRun = Boolean(snap.desktop?.running);
    const dSup = snap.desktop?.supported !== false;
    $('btn-desktop-quick').hidden = !dSup;
    $('btn-desktop-quick').setAttribute('aria-pressed', String(dRun));
    $('desktop-card').hidden = !dSup;
    $('desktop-badge').textContent = dRun ? 'Floating' : 'Off';
    $('btn-desktop-launch').textContent = dRun ? 'Hide Dynamic Sanctuary' : 'Launch Dynamic Sanctuary';
    $('pref-desktop-ontop').checked = prefs.desktopAlwaysOnTop !== false;
    $('pref-desktop-reveal').checked = prefs.desktopAutoReveal !== false;
    document.querySelectorAll('[data-dform]').forEach(b => {
      b.classList.toggle('is-selected', b.dataset.dform === (prefs.desktopForm || 'pill'));
    });
    document.querySelectorAll('[data-dstyle]').forEach(b => {
      b.classList.toggle('is-selected', b.dataset.dstyle === (prefs.desktopStyle || 'maiden'));
    });
    document.querySelectorAll('[data-dsize]').forEach(b => {
      b.classList.toggle('is-selected', b.dataset.dsize === (prefs.desktopSize || 'medium'));
    });

    $('btn-maiden').setAttribute('aria-pressed', String(Boolean(prefs.showMaiden)));
    $('btn-lantern').setAttribute('aria-pressed', String(Boolean(prefs.lanternLit)));
    $('pref-maiden').checked = Boolean(prefs.showMaiden);
    $('pref-whispers').checked = Boolean(prefs.showWhispers);
    $('pref-battery').checked = Boolean(prefs.batteryGuard);
    $('pref-chime').checked = Boolean(prefs.completionChime);

    // Sync sound off if muted from Floating Overlay (never double-play!)
    if (prefs.soundMaster === false && audio.enabled) {
      setSoundUi(false, false);
    }

    audio.setVolumes(prefs.volumes || {});
    for (const [k, v] of Object.entries(prefs.volumes || {})) {
      const pct = Math.round(v * 100);
      const slider = document.querySelector(`input[data-vol="${k}"]`);
      const label = document.querySelector(`[data-vol-val="${k}"]`);
      if (slider && document.activeElement !== slider) slider.value = String(pct);
      if (label) label.textContent = `${pct}%`;
    }

    // 5. Sanctuary stats & visitors
    $('stat-sessions').textContent = String(prefs.sessionsCompleted || 0);
    $('stat-fed').textContent = String(prefs.koiFed || 0);
    $('stat-pats').textContent = String((prefs.maidenPats || 0) + (prefs.focusCompleted || 0));
    $('vis-gold').classList.toggle('is-unlocked', Boolean(unlocks.goldenKoi));
    $('vis-platinum').classList.toggle('is-unlocked', Boolean(unlocks.platinumKoi));
    $('vis-fireflies').classList.toggle('is-unlocked', Boolean(unlocks.fireflies));
  }

  // === TAB SWITCHING ===
  document.querySelectorAll('.dock-tab').forEach(btn => {
    btn.addEventListener('click', () => {
      const tab = btn.dataset.tab;
      document.querySelectorAll('.dock-tab').forEach(b => {
        const active = b.dataset.tab === tab;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-selected', String(active));
      });
      document.querySelectorAll('.tab-panel').forEach(p => {
        p.hidden = p.dataset.panel !== tab;
      });
    });
  });

  // === POND & QUICK ACTIONS ===
  $('weather-btn').addEventListener('click', () => {
    const cur = lastSnapshot?.prefs?.weather || 'auto';
    const next = WEATHER_ORDER[(WEATHER_ORDER.indexOf(cur) + 1) % WEATHER_ORDER.length];
    void postApi('/api/prefs', { weather: next });
  });

  $('btn-desktop-quick').addEventListener('click', () => {
    void postApi('/api/desktop', { action: 'toggle' });
  });
  $('btn-desktop-launch').addEventListener('click', () => {
    void postApi('/api/desktop', { action: 'toggle' });
  });
  document.querySelectorAll('[data-dform]').forEach(btn => {
    btn.addEventListener('click', () => {
      void postApi('/api/prefs', { desktopForm: btn.dataset.dform });
    });
  });
  document.querySelectorAll('[data-dstyle]').forEach(btn => {
    btn.addEventListener('click', () => {
      void postApi('/api/prefs', { desktopStyle: btn.dataset.dstyle });
    });
  });
  document.querySelectorAll('[data-dsize]').forEach(btn => {
    btn.addEventListener('click', () => {
      void postApi('/api/prefs', { desktopSize: btn.dataset.dsize });
    });
  });
  $('pref-desktop-reveal').addEventListener('change', e => {
    void postApi('/api/prefs', { desktopAutoReveal: e.target.checked });
  });
  $('pref-desktop-ontop').addEventListener('change', e => {
    void postApi('/api/prefs', { desktopAlwaysOnTop: e.target.checked });
  });

  $('btn-maiden').addEventListener('click', () => {
    const cur = lastSnapshot?.prefs?.showMaiden ?? true;
    void postApi('/api/prefs', { showMaiden: !cur });
  });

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
    if (persist) void postApi('/api/prefs', { soundMaster: Boolean(on) });
  }

  $('btn-sound-quick').addEventListener('click', () => setSoundUi(!audio.enabled));
  $('sound-master-toggle').addEventListener('change', e => setSoundUi(e.target.checked));

  document.querySelectorAll('input[data-vol]').forEach(inp => {
    inp.addEventListener('input', () => {
      const k = inp.dataset.vol;
      const pct = Number(inp.value);
      const label = document.querySelector(`[data-vol-val="${k}"]`);
      if (label) label.textContent = `${pct}%`;
      audio.setVolumes({ [k]: pct / 100 });
    });
    inp.addEventListener('change', () => {
      const k = inp.dataset.vol;
      void postApi('/api/prefs', { volumes: { [k]: Number(inp.value) / 100 } });
    });
  });

  $('btn-test-chime').addEventListener('click', () => audio.playFurinChime());
  $('btn-test-bamboo').addEventListener('click', () => audio.playBambooKnock());

  document.querySelectorAll('[data-preview]').forEach(btn => {
    btn.addEventListener('click', () => {
      void postApi('/api/action', { kind: 'preview_state', state: btn.dataset.preview });
    });
  });

  $('btn-pat-chip').addEventListener('click', () => pond.triggerPat());
  $('btn-feed-chip').addEventListener('click', () => pond.dropFood());

  $('pref-maiden').addEventListener('change', e => {
    void postApi('/api/prefs', { showMaiden: e.target.checked });
  });
  $('pref-whispers').addEventListener('change', e => {
    void postApi('/api/prefs', { showWhispers: e.target.checked });
  });
  $('pref-battery').addEventListener('change', e => {
    void postApi('/api/prefs', { batteryGuard: e.target.checked });
  });
  $('pref-chime').addEventListener('change', e => {
    void postApi('/api/prefs', { completionChime: e.target.checked });
  });

  // === SYNCED INCENSE FOCUS TIMER CONTROLS ===
  $('btn-focus-toggle').addEventListener('click', () => {
    void postApi('/api/action', { kind: 'focus_toggle' });
  });

  $('btn-focus-reset').addEventListener('click', () => {
    void postApi('/api/action', { kind: 'focus_reset' });
  });

  document.querySelectorAll('[data-mins]').forEach(btn => {
    btn.addEventListener('click', () => {
      const mins = Number(btn.dataset.mins) || 25;
      void postApi('/api/action', { kind: 'focus_set', minutes: mins });
    });
  });

  // Smooth local 1s tick when Focus Timer is running
  setInterval(() => {
    if (focus.running) renderFocus();
  }, 1000);

  // === HOST THEME OBSERVER + LIVE POLLING ===
  new MutationObserver(() => syncRootTheme()).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme', 'style', 'class'],
  });
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', syncRootTheme);

  async function poll() {
    if (document.hidden) return;
    syncRootTheme();
    try {
      const snap = await apiFetch('/api/state');
      applySnapshot(snap);
    } catch {
      // Ignore transient startup retries
    }
  }

  syncRootTheme();
  renderFocus();
  void poll();
  setInterval(() => void poll(), 1600);
})();
