import { readdirSync, readFileSync, statSync } from 'node:fs';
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

  // Fallback: pick most recently updated conversation transcript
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

const cache = new Map();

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
      outputTokens: 0,
      turns: 0,
      toolCalls: 0,
      updatedAt: null,
    };
  }

  const key = `${found.path}:${found.stat.mtimeMs}:${found.stat.size}`;
  if (cache.has(key)) return cache.get(key);

  let lastInput = 0;
  let lastCache = 0;
  let lastOutput = 0;
  let totalCache = 0;
  let totalPrompt = 0;
  let modelRaw = null;
  let turns = 0;
  let toolCalls = 0;

  try {
    const raw = readFileSync(found.path, 'utf8');
    const lines = raw.split('\n');
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (!line || line[0] !== '{') continue;
      let step;
      try {
        step = JSON.parse(line);
      } catch {
        continue;
      }
      if (step.type === 'USER_INPUT') turns++;
      if (Array.isArray(step.tool_calls)) toolCalls += step.tool_calls.length;
      if (step.type === 'PLANNER_RESPONSE') {
        if (typeof step.model === 'string' && step.model) modelRaw = step.model;
        const inp = Number.isFinite(step.input_tokens) && step.input_tokens > 0 ? step.input_tokens : 0;
        const cch = Number.isFinite(step.cache_read_tokens) && step.cache_read_tokens > 0 ? step.cache_read_tokens : 0;
        const out = Number.isFinite(step.output_tokens) && step.output_tokens > 0 ? step.output_tokens : 0;
        if (inp + cch > 0) {
          lastInput = inp;
          lastCache = cch;
          lastOutput = out;
          totalPrompt += inp + cch;
          totalCache += cch;
        }
      }
    }
  } catch {
    // Return best-effort zero snapshot if file rotates mid-read
  }

  const usedTokens = lastInput + lastCache;
  const limitTokens = modelLimit(modelRaw);
  const usedPercent = Math.min(100, Number(((usedTokens / limitTokens) * 100).toFixed(1)));
  const latestCacheHit = usedTokens > 0 ? Math.round((lastCache / usedTokens) * 100) : 0;
  const avgCacheHit = totalPrompt > 0 ? Math.round((totalCache / totalPrompt) * 100) : 0;

  const result = {
    available: true,
    conversationId: found.conversationId,
    model: formatModelLabel(modelRaw),
    modelRaw,
    usedTokens,
    limitTokens,
    usedPercent,
    cacheHitPercent: latestCacheHit,
    avgCacheHitPercent: avgCacheHit,
    outputTokens: lastOutput,
    turns,
    toolCalls,
    updatedAt: Math.round(found.stat.mtimeMs),
  };

  if (cache.size > 16) cache.clear();
  cache.set(key, result);
  return result;
}
