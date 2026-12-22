import { closeSync, openSync, readdirSync, readSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';

const DEFAULT_CONTEXT_LIMIT = 512_000;
const UUID_RE = /^[a-zA-Z0-9_-]{8,128}$/;

function safeStat(p) {
  try {
    return statSync(p);
  } catch {
    return null;
  }
}

function findBrainRoots(hintAppDataDir) {
  const roots = new Set();
  const candidates = [
    hintAppDataDir,
    process.env.ANTIGRAVITY_APP_DATA_DIR,
    process.env.ANTIGRAVITY_EXECUTABLE_DATA_DIR,
    join(homedir(), '.gemini', 'antigravity'),
  ].filter(Boolean);

  for (const raw of candidates) {
    let dir = resolve(raw);
    for (let i = 0; i < 4; i++) {
      const brain = join(dir, 'brain');
      if (safeStat(brain)?.isDirectory()) {
        roots.add(brain);
        break;
      }
      const parent = resolve(dir, '..');
      if (parent === dir) break;
      dir = parent;
    }
  }
  return [...roots];
}

function findTranscriptPath(conversationId, hintAppDataDir) {
  const roots = findBrainRoots(hintAppDataDir);
  if (conversationId && UUID_RE.test(conversationId)) {
    for (const brain of roots) {
      const p = join(brain, conversationId, '.system_generated', 'logs', 'transcript.jsonl');
      const st = safeStat(p);
      if (st?.isFile()) return { path: p, stat: st, conversationId };
    }
  }

  let best = null;
  for (const brain of roots) {
    let entries;
    try {
      entries = readdirSync(brain, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const ent of entries) {
      if (!ent.isDirectory() || !UUID_RE.test(ent.name)) continue;
      const p = join(brain, ent.name, '.system_generated', 'logs', 'transcript.jsonl');
      const st = safeStat(p);
      if (st?.isFile() && (!best || st.mtimeMs > best.stat.mtimeMs)) {
        best = { path: p, stat: st, conversationId: ent.name };
      }
    }
  }
  return best;
}

function formatModelLabel(raw) {
  if (!raw || typeof raw !== 'string') return 'Antigravity';
  const s = raw.toLowerCase();
  if (s.includes('neon')) return 'Gemini Neon';
  if (s.includes('carbon')) return 'Gemini Carbon';
  if (s.includes('helium')) return 'Gemini Helium';
  if (s.includes('hydrogen')) return 'Gemini Hydrogen';
  if (s.includes('claude')) return 'Claude';
  if (s.includes('gpt')) return 'GPT';
  return raw.replace(/[-_]+/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
}

function modelLimit(raw) {
  if (!raw || typeof raw !== 'string') return DEFAULT_CONTEXT_LIMIT;
  const s = raw.toLowerCase();
  if (s.includes('claude')) return 200_000;
  if (s.includes('helium') || s.includes('neon') || s.includes('carbon') || s.includes('gemini')) {
    return 512_000;
  }
  return DEFAULT_CONTEXT_LIMIT;
}

// Incremental O(new bytes) byte-offset cache per transcript file
const tailCache = new Map();

function readByteRangeUtf8(filePath, offset, length) {
  if (length <= 0) return '';
  const fd = openSync(filePath, 'r');
  try {
    const buf = Buffer.allocUnsafe(length);
    let total = 0;
    while (total < length) {
      const n = readSync(fd, buf, total, length - total, offset + total);
      if (n <= 0) break;
      total += n;
    }
    return buf.subarray(0, total).toString('utf8');
  } finally {
    closeSync(fd);
  }
}

function parseLinesIntoState(text, st) {
  const combined = st.partialLine + text;
  const lines = combined.split('\n');
  // Preserve any incomplete trailing line until the newline arrives
  st.partialLine = combined.endsWith('\n') ? '' : (lines.pop() || '');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line || line[0] !== '{') continue;
    let step;
    try {
      step = JSON.parse(line);
    } catch {
      continue;
    }
    if (step.type === 'USER_INPUT') st.turns++;
    if (Array.isArray(step.tool_calls)) st.toolCalls += step.tool_calls.length;
    if (step.type === 'PLANNER_RESPONSE') {
      if (typeof step.model === 'string' && step.model) st.modelRaw = step.model;
      const inp = Number.isFinite(step.input_tokens) && step.input_tokens > 0 ? step.input_tokens : 0;
      const cch = Number.isFinite(step.cache_read_tokens) && step.cache_read_tokens > 0 ? step.cache_read_tokens : 0;
      const out = Number.isFinite(step.output_tokens) && step.output_tokens > 0 ? step.output_tokens : 0;
      if (inp + cch > 0) {
        st.lastInput = inp;
        st.lastCache = cch;
        st.lastOutput = out;
        st.totalPrompt += inp + cch;
        st.totalCache += cch;
      }
    }
  }
}

export function readLiveContext(conversationId, hintAppDataDir) {
  const found = findTranscriptPath(conversationId, hintAppDataDir);
  if (!found) {
    return {
      available: false,
      conversationId: conversationId || null,
      model: 'Antigravity',
      usedTokens: 0,
      limitTokens: DEFAULT_CONTEXT_LIMIT,
      usedPercent: 0,
      cacheHitPercent: 0,
      avgCacheHitPercent: 0,
      outputTokens: 0,
      turns: 0,
      toolCalls: 0,
      updatedAt: null,
    };
  }

  let st = tailCache.get(found.path);
  const rotated = !st || st.ino !== found.stat.ino || found.stat.size < st.offset;
  if (!rotated && found.stat.size === st.offset && found.stat.mtimeMs === st.mtimeMs && st.result) {
    return st.result;
  }

  if (rotated) {
    st = {
      ino: found.stat.ino,
      offset: 0,
      mtimeMs: 0,
      partialLine: '',
      lastInput: 0,
      lastCache: 0,
      lastOutput: 0,
      totalPrompt: 0,
      totalCache: 0,
      modelRaw: null,
      turns: 0,
      toolCalls: 0,
      result: null,
    };
  }

  try {
    const delta = found.stat.size - st.offset;
    if (delta > 0) {
      const chunk = readByteRangeUtf8(found.path, st.offset, delta);
      parseLinesIntoState(chunk, st);
      st.offset = found.stat.size;
      st.mtimeMs = found.stat.mtimeMs;
    }
  } catch {
    // Best-effort snapshot if file rotates mid-read
  }

  const usedTokens = st.lastInput + st.lastCache;
  const limitTokens = modelLimit(st.modelRaw);
  const usedPercent = Math.min(100, Number(((usedTokens / limitTokens) * 100).toFixed(1)));
  const latestCacheHit = usedTokens > 0 ? Math.round((st.lastCache / usedTokens) * 100) : 0;
  const avgCacheHit = st.totalPrompt > 0 ? Math.round((st.totalCache / st.totalPrompt) * 100) : 0;

  st.result = {
    available: true,
    conversationId: found.conversationId,
    model: formatModelLabel(st.modelRaw),
    modelRaw: st.modelRaw,
    usedTokens,
    limitTokens,
    usedPercent,
    cacheHitPercent: latestCacheHit,
    avgCacheHitPercent: avgCacheHit,
    outputTokens: st.lastOutput,
    turns: st.turns,
    toolCalls: st.toolCalls,
    updatedAt: Math.round(found.stat.mtimeMs),
  };

  if (tailCache.size > 12) tailCache.clear();
  tailCache.set(found.path, st);
  return st.result;
}
