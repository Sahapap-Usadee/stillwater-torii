import { execFileSync, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { accessSync, constants, readFileSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { basename, dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  HOOK_STATE_PATH,
  SANCTUARY_PREFS_PATH,
  readJsonCached,
  writeJsonAtomic,
} from '../../scripts/hook-bridge.mjs';
import { readLiveContext } from '../../scripts/context-reader.mjs';

const VERSION = '4.1.0';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
};

const NO_STORE = { 'Cache-Control': 'no-store' };
const STATIC_CACHE = { 'Cache-Control': 'public, max-age=3600' };
const SCRATCHPAD_PATH = join(dirname(SANCTUARY_PREFS_PATH), 'scratchpad.json');
const OVERLAY_PID_PATH = join(dirname(SANCTUARY_PREFS_PATH), 'overlay.pid');
const BRIDGE_TOKEN = randomBytes(24).toString('hex');

// Compact Jewel sizes (px) — includes full unclipped transparent shadow runway
const ORB_SIZES = { compact: 140, medium: 160, large: 184 };
// Dynamic Pill & Constant-Height Command Drawer sizes (px)
const PILL_SIZE = { w: 404, h: 112 };
const DRAWER_SIZE = { w: 404, h: 488 };

const DEFAULT_PREFS = {
  lanternLit: true,
  showWhispers: true,
  batteryGuard: true,
  completionChime: true,
  soundMaster: false,
  desktopForm: 'pill', // 'pill' | 'orb'
  desktopStyle: 'maiden', // 'maiden' | 'ring' | 'pulse'
  desktopSize: 'medium', // 'compact' | 'medium' | 'large'
  desktopAlwaysOnTop: true,
  desktopAutoReveal: true,
  desktopGhost: false,
  hostTheme: null, // 'light' | 'dark' synced strictly from Antigravity
  desktopPos: null,
  volumes: {
    tide: 0.44,
    chime: 0.36,
    complete: 0.55,
  },
  focusMinutes: 25,
  koiFed: 0,
  maidenPats: 0,
  sessionsCompleted: 0,
  focusCompleted: 0,
  lastSessionAt: null,
};

const DEFAULT_SCRATCHPAD = {
  draft: '',
  pins: [],
  updatedAt: null,
};

const WHISPERS = {
  pat: [
    'The water is calm.',
    'Take a slow breath.',
    'Still water reflects clearly.',
    'Rest your eyes for a moment.',
    'A gentle tide returns.',
  ],
  feed: [
    'The koi gathered near the steps.',
    'Small ripples reach the torii.',
    'They remembered you.',
  ],
  thinking: ['Listening to the current…', 'Letting the thought settle…'],
  reading: ['Tracing the quiet lines…', 'Reading through the files…'],
  coding: ['Shaping each stone carefully…', 'Steady hands, clear water…'],
  done: ['All clear. Well crafted.', 'The ripple has settled.', 'Another step complete.'],
  error: ['A stone tripped the current.', 'Pause and check the footing.'],
};

function pickWhisper(kind) {
  const pool = WHISPERS[kind] || WHISPERS.pat;
  return pool[Math.floor(Math.random() * pool.length)];
}

// Memoized mtime-backed prefs & scratchpad readers (0 disk reads & 0 allocations when unchanged)
let lastRawPrefs = null;
let lastMergedPrefs = null;
let prefsGen = 1;

function readPrefs() {
  const stored = readJsonCached(SANCTUARY_PREFS_PATH, null);
  if (stored === lastRawPrefs && lastMergedPrefs) return lastMergedPrefs;
  lastRawPrefs = stored;
  const s = stored && typeof stored === 'object' ? stored : {};
  const merged = {
    ...DEFAULT_PREFS,
    ...s,
    volumes: {
      tide: s?.volumes?.tide ?? DEFAULT_PREFS.volumes.tide,
      chime: s?.volumes?.chime ?? DEFAULT_PREFS.volumes.chime,
      complete: s?.volumes?.complete ?? DEFAULT_PREFS.volumes.complete,
    },
  };
  delete merged.weather;
  lastMergedPrefs = merged;
  prefsGen++;
  return merged;
}

function savePrefs(patch) {
  const cur = readPrefs();
  const merged = {
    ...cur,
    ...patch,
    volumes: { ...cur.volumes, ...(patch?.volumes || {}) },
  };
  writeJsonAtomic(SANCTUARY_PREFS_PATH, merged);
  lastRawPrefs = null;
  lastMergedPrefs = merged;
  prefsGen++;
  return merged;
}

let lastRawScratch = null;
let lastCleanScratch = null;
let scratchGen = 1;

function readScratchpad() {
  const stored = readJsonCached(SCRATCHPAD_PATH, null);
  if (stored === lastRawScratch && lastCleanScratch) return lastCleanScratch;
  lastRawScratch = stored;
  if (!stored || typeof stored !== 'object') {
    lastCleanScratch = { ...DEFAULT_SCRATCHPAD };
  } else {
    lastCleanScratch = {
      draft: typeof stored.draft === 'string' ? stored.draft.slice(0, 4000) : '',
      pins: Array.isArray(stored.pins)
        ? stored.pins.filter(p => p && typeof p.text === 'string' && p.text.trim()).slice(0, 6)
        : [],
      updatedAt: stored.updatedAt || null,
    };
  }
  scratchGen++;
  return lastCleanScratch;
}

function saveScratchpad(next) {
  const clean = {
    draft: typeof next.draft === 'string' ? next.draft.slice(0, 4000) : '',
    pins: Array.isArray(next.pins)
      ? next.pins.filter(p => p && typeof p.text === 'string' && p.text.trim()).slice(0, 6)
      : [],
    updatedAt: Date.now(),
  };
  writeJsonAtomic(SCRATCHPAD_PATH, clean);
  lastRawScratch = null;
  lastCleanScratch = clean;
  scratchGen++;
  return clean;
}

// === SHARED FOCUS TIMER STATE (SYNCED BETWEEN SIDE PANE & FLOATING OVERLAY) ===
const initPrefs = readPrefs();
const focusState = {
  totalSec: (initPrefs.focusMinutes || 25) * 60,
  remainSec: (initPrefs.focusMinutes || 25) * 60,
  running: false,
  endsAt: null,
  completedEventId: null,
};

function resolveFocus(now = Date.now()) {
  if (focusState.running && focusState.endsAt) {
    const left = Math.max(0, Math.ceil((focusState.endsAt - now) / 1000));
    focusState.remainSec = left;
    if (left <= 0) {
      focusState.running = false;
      focusState.endsAt = null;
      focusState.completedEventId = `focus-${now}`;
      const prefs = readPrefs();
      savePrefs({ focusCompleted: (prefs.focusCompleted || 0) + 1 });
    }
  }
  return {
    totalSec: focusState.totalSec,
    remainSec: focusState.remainSec,
    running: focusState.running,
    endsAt: focusState.endsAt,
    completedEventId: focusState.completedEventId,
  };
}

// === LIVE TURN STOPWATCH TRACKER ===
const ACTIVE_STATES = new Set(['thinking', 'reading', 'coding', 'running']);
let turnStartedAt = null;
let lastTurnDurationSec = 0;

function trackTurnTiming(state, hookTurnStartedAt, updatedAt, now) {
  if (ACTIVE_STATES.has(state)) {
    if (hookTurnStartedAt && now - hookTurnStartedAt < 600_000) {
      turnStartedAt = hookTurnStartedAt;
    } else if (!turnStartedAt) {
      turnStartedAt = (updatedAt && now - updatedAt < 90_000) ? updatedAt : now;
    }
    return {
      active: true,
      startedAt: turnStartedAt,
      elapsedSec: Math.max(0, Math.floor((now - turnStartedAt) / 1000)),
      lastDurationSec: lastTurnDurationSec,
    };
  }
  if (turnStartedAt) {
    lastTurnDurationSec = Math.max(1, Math.floor((now - turnStartedAt) / 1000));
    turnStartedAt = null;
  }
  return {
    active: false,
    startedAt: null,
    elapsedSec: 0,
    lastDurationSec: lastTurnDurationSec,
  };
}

// === NATIVE MACOS FLOATING DESKTOP OVERLAY CONTROLLER ===
const OVERLAY_BIN = fileURLToPath(new URL('../../desktop/stillwater-overlay', import.meta.url));
let desktopProc = null;
let desktopBridgePort = null;

function isOverlayAvailable() {
  if (process.platform !== 'darwin') return false;
  try {
    accessSync(OVERLAY_BIN, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

function isOverlayRunning() {
  return Boolean(desktopProc && desktopProc.exitCode === null && !desktopProc.killed);
}

function cleanupOrphanOverlay() {
  try {
    const raw = readFileSync(OVERLAY_PID_PATH, 'utf8').trim();
    const pid = Number(raw);
    if (Number.isInteger(pid) && pid > 1 && pid !== process.pid) {
      const cmd = execFileSync('ps', ['-p', String(pid), '-o', 'command='], { encoding: 'utf8', timeout: 800 }).trim();
      if (cmd.includes('stillwater-overlay')) {
        process.kill(pid, 'SIGTERM');
      }
    }
  } catch {}
  try { unlinkSync(OVERLAY_PID_PATH); } catch {}
}

function stopOverlay() {
  if (isOverlayRunning()) {
    try { desktopProc.kill('SIGTERM'); } catch {}
  }
  desktopProc = null;
  try { unlinkSync(OVERLAY_PID_PATH); } catch {}
}

function startOverlay() {
  if (!isOverlayAvailable() || !desktopBridgePort) return false;
  if (isOverlayRunning()) return true;
  cleanupOrphanOverlay();
  const prefs = readPrefs();
  const isPill = prefs.desktopForm !== 'orb';
  const orbSz = ORB_SIZES[prefs.desktopSize] || ORB_SIZES.medium;
  const initW = isPill ? PILL_SIZE.w : orbSz;
  const initH = isPill ? PILL_SIZE.h : orbSz;
  const args = [
    '--url', `http://127.0.0.1:${desktopBridgePort}/desktop?token=${BRIDGE_TOKEN}&form=${isPill ? 'pill' : 'orb'}`,
    '--width', String(initW),
    '--height', String(initH),
    '--on-top', prefs.desktopAlwaysOnTop === false ? '0' : '1',
  ];
  if (prefs.desktopPos && Number.isFinite(prefs.desktopPos.x) && Number.isFinite(prefs.desktopPos.y)) {
    args.push('--x', String(Math.round(prefs.desktopPos.x)), '--y', String(Math.round(prefs.desktopPos.y)));
  }
  const proc = spawn(OVERLAY_BIN, args, { stdio: 'ignore' });
  desktopProc = proc;
  try { writeFileSync(OVERLAY_PID_PATH, `${proc.pid}\n`, { mode: 0o600 }); } catch {}
  proc.once('exit', () => {
    if (desktopProc === proc) {
      desktopProc = null;
      try { unlinkSync(OVERLAY_PID_PATH); } catch {}
    }
  });
  return true;
}

process.once('exit', stopOverlay);
process.once('SIGTERM', () => { stopOverlay(); process.exit(0); });
process.once('SIGINT', () => { stopOverlay(); process.exit(0); });
process.once('SIGHUP', () => { stopOverlay(); process.exit(0); });

// === HOOK & SNAPSHOT STATE ===
let previewOverride = null;

function resolveEffectiveHook(now = Date.now()) {
  if (previewOverride && previewOverride.until > now) {
    return {
      state: previewOverride.state,
      tool: previewOverride.tool || null,
      actionLabel: previewOverride.label || null,
      event: 'Preview',
      eventId: previewOverride.id,
      updatedAt: previewOverride.at,
      turnToolCount: previewOverride.turnToolCount || 2,
      lastStopEventId: previewOverride.state === 'done' ? previewOverride.id : null,
      recentEvents: [{ at: previewOverride.at, label: previewOverride.label, kind: previewOverride.state }],
      isPreview: true,
    };
  }
  previewOverride = null;

  const hook = readJsonCached(HOOK_STATE_PATH, null);
  if (!hook) {
    return {
      state: 'idle',
      tool: null,
      actionLabel: null,
      event: null,
      eventId: null,
      updatedAt: null,
      turnToolCount: 0,
      lastStopEventId: null,
      recentEvents: [],
      isPreview: false,
    };
  }

  let state = hook.state || 'idle';
  const age = hook.updatedAt ? now - hook.updatedAt : Infinity;
  if (state === 'error' && (!hook.errorUntil || now > hook.errorUntil)) state = 'idle';
  else if (state === 'done' && (!hook.doneUntil || now > hook.doneUntil)) state = 'idle';
  else if (ACTIVE_STATES.has(state) && age > 90_000) {
    state = 'idle';
  }

  return {
    state,
    tool: hook.tool || null,
    actionLabel: hook.actionLabel || null,
    event: hook.event || null,
    eventId: hook.eventId || null,
    conversationId: hook.conversationId || null,
    appDataDir: hook.appDataDir || null,
    updatedAt: hook.updatedAt || null,
    turnStartedAt: hook.turnStartedAt || null,
    turnToolCount: hook.turnToolCount || 0,
    lastStopEventId: hook.lastStopEventId || null,
    recentEvents: Array.isArray(hook.recentEvents) ? hook.recentEvents.slice(-8) : [],
    isPreview: false,
  };
}

function computeRev({ hook, context, focus, turn, desktopRunning }) {
  const focusKey = focus.running
    ? `1:${focus.endsAt}:${focus.totalSec}`
    : `0:${focus.remainSec}:${focus.totalSec}:${focus.completedEventId || ''}`;
  return [
    hook.eventId || '',
    hook.state,
    hook.actionLabel || '',
    context.conversationId || '',
    context.updatedAt || 0,
    context.usedTokens,
    context.toolCalls,
    context.turns,
    focusKey,
    turn.active ? `1:${turn.startedAt}` : `0:${turn.lastDurationSec}`,
    prefsGen,
    scratchGen,
    desktopRunning ? 1 : 0,
  ].join('|');
}

function buildSnapshot(query = {}, extra = {}, allowUnchanged = false) {
  const now = Date.now();
  const focus = resolveFocus(now);
  const hook = resolveEffectiveHook(now);
  const turn = trackTurnTiming(hook.state, hook.turnStartedAt, hook.updatedAt, now);
  const prefs = readPrefs();
  const scratchpad = readScratchpad();
  const reqConv = typeof query?.conversationId === 'string' && query.conversationId ? query.conversationId : hook.conversationId;
  const context = readLiveContext(reqConv, hook.appDataDir);
  const desktopRunning = isOverlayRunning();

  const rev = computeRev({ hook, context, focus, turn, desktopRunning });
  if (allowUnchanged && !extra.whisper && typeof query?.since === 'string' && query.since === rev) {
    return { unchanged: true, rev, now };
  }

  return {
    now,
    rev,
    version: VERSION,
    hook,
    turn,
    context,
    focus,
    scratchpad,
    prefs,
    desktop: {
      supported: isOverlayAvailable(),
      running: desktopRunning,
      sizes: { orb: ORB_SIZES, pill: PILL_SIZE, drawer: DRAWER_SIZE },
    },
    ...extra,
  };
}

function handlePrefsUpdate(data) {
  const allowed = {};
  if (typeof data?.lanternLit === 'boolean') allowed.lanternLit = data.lanternLit;
  if (typeof data?.showWhispers === 'boolean') allowed.showWhispers = data.showWhispers;
  if (typeof data?.batteryGuard === 'boolean') allowed.batteryGuard = data.batteryGuard;
  if (typeof data?.completionChime === 'boolean') allowed.completionChime = data.completionChime;
  if (typeof data?.soundMaster === 'boolean') allowed.soundMaster = data.soundMaster;
  if (['pill', 'orb'].includes(data?.desktopForm)) allowed.desktopForm = data.desktopForm;
  if (['maiden', 'ring', 'pulse'].includes(data?.desktopStyle)) allowed.desktopStyle = data.desktopStyle;
  if (['compact', 'medium', 'large'].includes(data?.desktopSize)) allowed.desktopSize = data.desktopSize;
  if (typeof data?.desktopAlwaysOnTop === 'boolean') allowed.desktopAlwaysOnTop = data.desktopAlwaysOnTop;
  if (typeof data?.desktopAutoReveal === 'boolean') allowed.desktopAutoReveal = data.desktopAutoReveal;
  if (typeof data?.desktopGhost === 'boolean') allowed.desktopGhost = data.desktopGhost;
  if (['light', 'dark'].includes(data?.hostTheme)) allowed.hostTheme = data.hostTheme;
  if (data?.desktopPos && Number.isFinite(data.desktopPos.x) && Number.isFinite(data.desktopPos.y)) {
    allowed.desktopPos = { x: Math.round(data.desktopPos.x), y: Math.round(data.desktopPos.y) };
  }
  if (Number.isFinite(data?.focusMinutes) && data.focusMinutes >= 5 && data.focusMinutes <= 90) {
    allowed.focusMinutes = Math.round(data.focusMinutes);
  }
  if (data?.volumes && typeof data.volumes === 'object') {
    const vols = {};
    for (const k of ['tide', 'chime', 'complete']) {
      if (Number.isFinite(data.volumes[k])) {
        vols[k] = Math.max(0, Math.min(1, Number(data.volumes[k])));
      }
    }
    if (Object.keys(vols).length) allowed.volumes = vols;
  }
  savePrefs(allowed);
  return buildSnapshot(data);
}

function handleScratchpadUpdate(data) {
  const cur = readScratchpad();
  const action = data?.action || 'draft';
  if (action === 'draft' && typeof data?.draft === 'string') {
    saveScratchpad({ ...cur, draft: data.draft });
  } else if (action === 'pin') {
    const text = String(data?.text || cur.draft || '').trim();
    if (text) {
      const pins = [
        { id: `p-${Date.now()}`, text: text.slice(0, 1200), at: Date.now() },
        ...cur.pins.filter(p => p.text !== text),
      ].slice(0, 6);
      saveScratchpad({ ...cur, draft: '', pins });
    }
  } else if (action === 'delete_pin' && data?.id) {
    saveScratchpad({ ...cur, pins: cur.pins.filter(p => p.id !== data.id) });
  } else if (action === 'clear') {
    saveScratchpad({ ...cur, draft: '' });
  }
  return buildSnapshot(data);
}

function handleAction(data) {
  const kind = data?.kind;
  const prefs = readPrefs();
  const now = Date.now();
  let whisper = null;

  if (kind === 'feed') {
    savePrefs({ koiFed: (prefs.koiFed || 0) + 1 });
    if ((prefs.koiFed || 0) % 2 === 0) whisper = pickWhisper('feed');
  } else if (kind === 'pat') {
    savePrefs({ maidenPats: (prefs.maidenPats || 0) + 1 });
    whisper = pickWhisper('pat');
  } else if (kind === 'focus_toggle') {
    resolveFocus(now);
    if (focusState.running) {
      focusState.running = false;
      focusState.endsAt = null;
    } else {
      if (focusState.remainSec <= 0) focusState.remainSec = focusState.totalSec;
      focusState.running = true;
      focusState.endsAt = now + focusState.remainSec * 1000;
      whisper = 'Focus started. Calm waters.';
    }
  } else if (kind === 'focus_reset') {
    focusState.running = false;
    focusState.endsAt = null;
    focusState.remainSec = focusState.totalSec;
  } else if (kind === 'focus_set') {
    const mins = Math.max(5, Math.min(90, Math.round(Number(data?.minutes) || 25)));
    focusState.running = false;
    focusState.endsAt = null;
    focusState.totalSec = mins * 60;
    focusState.remainSec = mins * 60;
    savePrefs({ focusMinutes: mins });
  } else if (kind === 'preview_state') {
    const cycle = [
      { state: 'thinking', label: 'Reflecting on prompt', tool: null },
      { state: 'reading', label: 'Read context-reader.mjs', tool: 'read_file' },
      { state: 'coding', label: 'Edited pond-engine.js', tool: 'edit_file' },
      { state: 'running', label: 'Ran verification suite', tool: 'run_command' },
      { state: 'done', label: 'Turn complete', tool: null },
      { state: 'idle', label: 'Calm stillwater', tool: null },
    ];
    const requested = cycle.find(c => c.state === data?.state) || cycle[0];
    if (requested.state === 'idle') {
      previewOverride = null;
    } else {
      previewOverride = {
        ...requested,
        id: `preview-${now}`,
        at: now,
        until: now + 6500,
      };
      whisper = pickWhisper(requested.state);
    }
  }
  return buildSnapshot(data, whisper ? { whisper } : {});
}

function handleDesktopControl(data) {
  const action = data?.action || 'toggle';
  if (action === 'start') startOverlay();
  else if (action === 'stop') stopOverlay();
  else {
    if (isOverlayRunning()) stopOverlay();
    else startOverlay();
  }
  return buildSnapshot(data);
}

// === STATIC ASSET ALLOWLIST + MTIME BUFFER CACHE ===
const POND_ASSETS = new Set([
  'sprite-meta.json',
  'koi-kohaku.webp',
  'koi-sanke.webp',
  'koi-gold.webp',
  'koi-platinum.webp',
  'scene-light.webp',
  'scene-dark.webp',
  'scene-dark-unlit.webp',
  'maiden-light-blink.webp',
  'maiden-light-hair.webp',
  'maiden-light-foot-near.webp',
  'maiden-light-foot-far.webp',
  'maiden-dark-blink.webp',
  'maiden-dark-hair.webp',
  'maiden-dark-foot-near.webp',
  'maiden-dark-foot-far.webp',
]);

const DESKTOP_FILES = {
  '/desktop': './desktop.html',
  '/desktop.css': './desktop.css',
  '/desktop.js': './desktop.js',
  '/pond-engine.js': './pond-engine.js',
  '/audio-engine.js': './audio-engine.js',
};

const staticMemCache = new Map();
function readStaticCached(relUrl) {
  const fullPath = fileURLToPath(relUrl);
  const st = statSync(fullPath);
  const hit = staticMemCache.get(fullPath);
  if (hit && hit.mtimeMs === st.mtimeMs && hit.size === st.size) return hit.buf;
  const buf = readFileSync(fullPath);
  staticMemCache.set(fullPath, { mtimeMs: st.mtimeMs, size: st.size, buf });
  return buf;
}

// Strictly loopback-only HTTP bridge server with Host, Origin, and cryptographic session token protection
async function startDesktopBridgeServer() {
  const server = http.createServer(async (req, res) => {
    const expectedHost = `127.0.0.1:${desktopBridgePort}`;
    if (req.headers.host !== expectedHost) {
      res.writeHead(403, NO_STORE);
      res.end('Forbidden');
      return;
    }
    const origin = req.headers.origin;
    if (origin && origin !== `http://${expectedHost}`) {
      res.writeHead(403, NO_STORE);
      res.end('Forbidden');
      return;
    }

    const url = new URL(req.url || '/', `http://${expectedHost}`);
    const method = (req.method || 'GET').toUpperCase();

    if (method === 'GET' && url.pathname === '/desktop') {
      if (url.searchParams.get('token') !== BRIDGE_TOKEN) {
        res.writeHead(403, NO_STORE);
        res.end('Forbidden');
        return;
      }
      try {
        const html = readStaticCached(new URL('./desktop.html', import.meta.url))
          .toString('utf8')
          .replace('<head>', `<head>\n  <meta name="stillwater-token" content="${BRIDGE_TOKEN}">`);
        res.writeHead(200, { 'Content-Type': MIME['.html'], ...NO_STORE });
        res.end(html);
      } catch {
        res.writeHead(404);
        res.end('Not found');
      }
      return;
    }

    if (method === 'GET' && DESKTOP_FILES[url.pathname]) {
      try {
        const rel = DESKTOP_FILES[url.pathname];
        const body = readStaticCached(new URL(rel, import.meta.url));
        res.writeHead(200, { 'Content-Type': MIME[extname(rel)] || 'application/octet-stream', ...NO_STORE });
        res.end(body);
      } catch {
        res.writeHead(404);
        res.end('Not found');
      }
      return;
    }

    if (method === 'GET' && url.pathname.startsWith('/assets/pond/')) {
      const name = basename(url.pathname);
      if (POND_ASSETS.has(name)) {
        try {
          const body = readStaticCached(new URL(`../../assets/pond/${name}`, import.meta.url));
          res.writeHead(200, { 'Content-Type': MIME[extname(name)] || 'application/octet-stream', ...STATIC_CACHE });
          res.end(body);
          return;
        } catch {}
      }
      res.writeHead(404);
      res.end('Not found');
      return;
    }

    if (url.pathname.startsWith('/api/')) {
      if (req.headers['x-stillwater-token'] !== BRIDGE_TOKEN) {
        res.writeHead(403, NO_STORE);
        res.end('Forbidden');
        return;
      }
      let data = Object.fromEntries(url.searchParams.entries());
      if (method === 'POST') {
        const chunks = [];
        let bytes = 0;
        for await (const c of req) {
          bytes += c.length;
          if (bytes > 65536) {
            res.writeHead(413, NO_STORE);
            res.end('Payload too large');
            return;
          }
          chunks.push(c);
        }
        const text = Buffer.concat(chunks).toString('utf8').trim();
        if (text) {
          try { data = { ...data, ...JSON.parse(text) }; } catch {}
        }
      }
      let out = null;
      if (url.pathname === '/api/state') out = buildSnapshot(data, {}, true);
      else if (url.pathname === '/api/prefs' && method === 'POST') out = handlePrefsUpdate(data);
      else if (url.pathname === '/api/action' && method === 'POST') out = handleAction(data);
      else if (url.pathname === '/api/scratchpad' && method === 'POST') out = handleScratchpadUpdate(data);
      else if (url.pathname === '/api/desktop' && method === 'POST') out = handleDesktopControl(data);
      if (out) {
        res.writeHead(200, { 'Content-Type': MIME['.json'], ...NO_STORE });
        res.end(JSON.stringify(out));
        return;
      }
    }

    res.writeHead(404);
    res.end('Not found');
  });

  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  desktopBridgePort = server.address().port;
}

await startDesktopBridgeServer();

// === SIDECAR APP REGISTRATION (OFFICIAL sidecar_sdk + STANDALONE FALLBACK) ===
function createStandaloneApp() {
  const pages = new Map();
  const apis = new Map();
  class LocalResponse {
    constructor(body, opts = {}) {
      this.body = body;
      this.status = opts.status || 200;
      this.contentType = opts.contentType || 'application/octet-stream';
      this.headers = opts.headers || {};
    }
  }
  const app = {
    config: {},
    page(route, handler) { pages.set(route, handler); },
    api(route, handler, method = 'GET') { apis.set(`${method.toUpperCase()} ${route}`, handler); },
    async run() {
      const port = Number(process.env.STILLWATER_PORT || 47912);
      const server = http.createServer(async (req, res) => {
        const url = new URL(req.url || '/', `http://127.0.0.1:${port}`);
        if (url.pathname === '/preload.js') {
          res.writeHead(200, { 'Content-Type': MIME['.js'], ...NO_STORE });
          res.end('window.sidecar = window.sidecar || { fetch: window.fetch.bind(window), conversationId: "" };\n');
          return;
        }
        const method = (req.method || 'GET').toUpperCase();
        const handler = (method === 'GET' && pages.get(url.pathname)) || apis.get(`${method} ${url.pathname}`);
        if (!handler) {
          res.writeHead(404, { 'Content-Type': 'text/plain', ...NO_STORE });
          res.end('Not found');
          return;
        }
        let data = Object.fromEntries(url.searchParams.entries());
        if (method === 'POST') {
          const chunks = [];
          for await (const c of req) chunks.push(c);
          const text = Buffer.concat(chunks).toString('utf8').trim();
          if (text) {
            try { data = { ...data, ...JSON.parse(text) }; } catch {}
          }
        }
        const out = await handler(data);
        if (out instanceof LocalResponse) {
          res.writeHead(out.status, { 'Content-Type': out.contentType, ...out.headers });
          res.end(out.body);
        } else {
          res.writeHead(200, { 'Content-Type': MIME['.json'], ...NO_STORE });
          res.end(JSON.stringify(out));
        }
      });
      await new Promise(resolve => server.listen(port, '127.0.0.1', resolve));
      console.log(`[stillwater-torii] standalone preview listening at http://127.0.0.1:${port}/ (bridge:${desktopBridgePort})`);
    },
  };
  return { app, ResponseClass: LocalResponse };
}

let app;
let ResponseClass;
try {
  const sdk = await import('sidecar_sdk');
  app = new sdk.SidecarApp();
  ResponseClass = sdk.Response;
} catch {
  ({ app, ResponseClass } = createStandaloneApp());
}

function jsonResponse(data, status = 200) {
  return new ResponseClass(JSON.stringify(data), {
    status,
    contentType: MIME['.json'],
    headers: NO_STORE,
  });
}

function staticFile(relPath, headers = NO_STORE) {
  const url = new URL(relPath, import.meta.url);
  const contentType = MIME[extname(relPath)] || 'application/octet-stream';
  return () => {
    try {
      const content = readStaticCached(url);
      return new ResponseClass(content, { contentType, headers });
    } catch {
      return new ResponseClass('Not found', { status: 404, headers: NO_STORE });
    }
  };
}

app.page('/', staticFile('./index.html'));
app.page('/desktop', staticFile('./desktop.html'));
for (const file of ['styles.css', 'desktop.css', 'desktop.js', 'pond-engine.js', 'audio-engine.js', 'app.js']) {
  app.api('/' + file, staticFile('./' + file), 'GET');
}
app.api('/assets/logo.svg', staticFile('../../assets/logo.svg', STATIC_CACHE), 'GET');
app.api('/favicon.ico', () => new ResponseClass('', { status: 204, headers: NO_STORE }), 'GET');

for (const name of POND_ASSETS) {
  app.api(`/assets/pond/${name}`, staticFile(`../../assets/pond/${name}`, STATIC_CACHE), 'GET');
}

app.api('/api/state', data => jsonResponse(buildSnapshot(data, {}, true)), 'GET');
app.api('/api/prefs', data => jsonResponse(handlePrefsUpdate(data)), 'POST');
app.api('/api/action', data => jsonResponse(handleAction(data)), 'POST');
app.api('/api/scratchpad', data => jsonResponse(handleScratchpadUpdate(data)), 'POST');
app.api('/api/desktop', data => jsonResponse(handleDesktopControl(data)), 'POST');

await app.run();
