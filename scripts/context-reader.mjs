import { closeSync, openSync, readdirSync, readSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join, resolve, sep } from 'node:path';
import { cleanToolName, unwrapArgBool, unwrapArgString } from './hook-bridge.mjs';

const DEFAULT_CONTEXT_LIMIT = 512_000;
const UUID_RE = /^[a-zA-Z0-9_-]{8,128}$/;
const MAX_SPARK_POINTS = 28;
const MAX_FILES = 36;
const MAX_COMMANDS = 15;
const FALLBACK_SCAN_TTL_MS = 10_000;
const ROOTS_CACHE_TTL_MS = 60_000;

const EDIT_TOOLS = new Set(['edit_file', 'replace_file_content', 'multi_replace_file_content']);
const WRITE_TOOLS = new Set(['write_file', 'write_to_file']);
const READ_TOOLS = new Set(['read_file', 'view_file', 'view_file_outline', 'view_code_item']);

// Caches that eliminate ~98% of redundant directory scans & syscalls across polling ticks
const brainRootsCache = new Map();
const convPathCache = new Map();
const fallbackScanCache = new Map();
const tailCache = new Map();

export function resetContextReaderCache() {
  brainRootsCache.clear();
  convPathCache.clear();
  fallbackScanCache.clear();
  tailCache.clear();
}

function safeStat(p) {
  try {
    return statSync(p);
  } catch {
    return null;
  }
}

function findBrainRoots(hintAppDataDir) {
  const cacheKey = hintAppDataDir || '__default__';
  const now = Date.now();
  const cached = brainRootsCache.get(cacheKey);
  if (cached && now - cached.at < ROOTS_CACHE_TTL_MS) return cached.roots;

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
  const list = [...roots];
  if (brainRootsCache.size > 16) brainRootsCache.clear();
  brainRootsCache.set(cacheKey, { roots: list, at: now });
  return list;
}

function findTranscriptPath(conversationId, hintAppDataDir) {
  const now = Date.now();

  // 1. O(1) cached direct lookup when conversationId is explicitly known:
  // NEVER fall back to an unrelated chat's transcript if this new chat has no transcript yet!
  if (conversationId && UUID_RE.test(conversationId)) {
    const cacheKey = `${hintAppDataDir || ''}::${conversationId}`;
    const hit = convPathCache.get(cacheKey);
    if (hit) {
      const st = safeStat(hit);
      if (st?.isFile()) return { path: hit, stat: st, conversationId };
      convPathCache.delete(cacheKey);
    }
    const roots = findBrainRoots(hintAppDataDir);
    for (const brain of roots) {
      const p = join(brain, conversationId, '.system_generated', 'logs', 'transcript.jsonl');
      const st = safeStat(p);
      if (st?.isFile()) {
        if (convPathCache.size > 24) convPathCache.clear();
        convPathCache.set(cacheKey, p);
        return { path: p, stat: st, conversationId };
      }
    }
    return null;
  }

  // 2. Throttled fallback scan across brain/ (re-scans at most once every 10s, O(1) statSync in between)
  const fbKey = hintAppDataDir || '__default__';
  const fb = fallbackScanCache.get(fbKey);
  if (fb && now - fb.scannedAt < FALLBACK_SCAN_TTL_MS) {
    if (!fb.path) return null;
    const st = safeStat(fb.path);
    if (st?.isFile()) return { path: fb.path, stat: st, conversationId: fb.conversationId };
  }

  const roots = findBrainRoots(hintAppDataDir);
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
  if (fallbackScanCache.size > 16) fallbackScanCache.clear();
  fallbackScanCache.set(fbKey, {
    path: best?.path || null,
    conversationId: best?.conversationId || null,
    scannedAt: now,
  });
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

function parseArgsSafe(raw) {
  if (!raw) return null;
  if (typeof raw === 'object') return raw;
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : null;
    } catch {
      return null;
    }
  }
  return null;
}

function compactParentDir(fullPath) {
  const dir = dirname(fullPath);
  if (!dir || dir === '.' || dir === sep) return '';
  const parts = dir.split(/[\\/]+/).filter(Boolean);
  return parts.slice(-2).join('/');
}

function recordToolFootprint(tc, stepTs, st) {
  const name = cleanToolName(tc?.name);
  if (!name) return;
  const args = parseArgsSafe(tc.arguments ?? tc.args ?? tc.input);
  if (!args) return;

  if (EDIT_TOOLS.has(name) || WRITE_TOOLS.has(name) || READ_TOOLS.has(name)) {
    const cleanPath = unwrapArgString(args.Path || args.path || args.TargetFile || args.targetFile || args.AbsolutePath);
    if (!cleanPath || cleanPath.length < 2) return;
    if (cleanPath.includes('/.system_generated/logs/transcript')) return;

    let nextStatus = 'read';
    if (EDIT_TOOLS.has(name)) nextStatus = 'modified';
    else if (WRITE_TOOLS.has(name)) nextStatus = unwrapArgBool(args.Overwrite) ? 'modified' : 'created';

    const existing = st.fileMap.get(cleanPath);
    if (existing) {
      existing.count += 1;
      existing.lastAt = stepTs || existing.lastAt;
      existing.seq = ++st.seq;
      if (existing.status === 'read' && nextStatus !== 'read') {
        existing.status = nextStatus;
      } else if (existing.status === 'modified' && nextStatus === 'created') {
        existing.status = 'created';
      }
    } else {
      st.fileMap.set(cleanPath, {
        path: cleanPath,
        name: basename(cleanPath),
        dir: compactParentDir(cleanPath),
        status: nextStatus,
        count: 1,
        lastAt: stepTs || Date.now(),
        seq: ++st.seq,
      });
    }
    return;
  }

  if (name === 'run_command') {
    const rawCmd = unwrapArgString(args.CommandLine || args.command);
    if (!rawCmd) return;
    const firstLine = rawCmd.split('\n').map(l => l.trim()).find(Boolean) || rawCmd;
    const rawSummary = unwrapArgString(args.toolSummary);
    const summary = rawSummary ? rawSummary.slice(0, 64) : firstLine.slice(0, 48);
    st.commands.push({
      summary,
      cmd: firstLine.slice(0, 240),
      fullCmd: rawCmd.slice(0, 500),
      at: stepTs || Date.now(),
      seq: ++st.seq,
    });
    if (st.commands.length > MAX_COMMANDS * 2) {
      st.commands = st.commands.slice(-MAX_COMMANDS);
    }
  }
}

function parseLinesIntoState(text, st) {
  const combined = st.partialLine + text;
  const lines = combined.split('\n');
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

    const stepTs = typeof step.created_at === 'string' ? Date.parse(step.created_at) : 0;
    const validTs = Number.isFinite(stepTs) && stepTs > 0 ? stepTs : 0;

    if (step.type === 'USER_INPUT') {
      st.turns++;
    } else if (step.type === 'CHECKPOINT') {
      st.compactions++;
      st.pendingCompaction = true;
    }

    if (Array.isArray(step.tool_calls)) {
      st.toolCalls += step.tool_calls.length;
      for (let j = 0; j < step.tool_calls.length; j++) {
        recordToolFootprint(step.tool_calls[j], validTs, st);
      }
    }

    if (step.type === 'PLANNER_RESPONSE') {
      if (typeof step.model === 'string' && step.model) st.modelRaw = step.model;
      const inp = Number.isFinite(step.input_tokens) && step.input_tokens > 0 ? step.input_tokens : 0;
      const cch = Number.isFinite(step.cache_read_tokens) && step.cache_read_tokens > 0 ? step.cache_read_tokens : 0;
      const out = Number.isFinite(step.output_tokens) && step.output_tokens > 0 ? step.output_tokens : 0;
      if (inp + cch > 0) {
        const used = inp + cch;
        const compactedHere = st.pendingCompaction || (st.prevUsed > 40_000 && used < st.prevUsed * 0.65);
        if (st.prevUsed > 0 && !compactedHere && used > st.prevUsed) {
          const delta = used - st.prevUsed;
          // Filter extreme outliers while keeping realistic per-step growth
          if (delta < 180_000) {
            st.recentDeltas.push(delta);
            if (st.recentDeltas.length > 10) st.recentDeltas.shift();
          }
        }
        st.prevUsed = used;
        st.lastInput = inp;
        st.lastCache = cch;
        st.lastOutput = out;
        st.totalPrompt += used;
        st.totalCache += cch;
        st.totalOutput += out;
        st.rawPoints.push({ tok: used, compacted: compactedHere });
        st.pendingCompaction = false;
      }
    }
  }
}

function buildSparkline(rawPoints, limitTokens) {
  if (!rawPoints.length) return [];
  const toPoint = p => ({
    pct: Math.min(100, Number(((p.tok / limitTokens) * 100).toFixed(1))),
    compacted: Boolean(p.compacted),
  });
  if (rawPoints.length <= MAX_SPARK_POINTS) {
    return rawPoints.map(toPoint);
  }
  // Evenly downsample while always preserving compaction markers and the newest point
  const out = [];
  const lastIdx = rawPoints.length - 1;
  const step = lastIdx / (MAX_SPARK_POINTS - 1);
  let prevPicked = -1;
  for (let i = 0; i < MAX_SPARK_POINTS; i++) {
    const idx = i === MAX_SPARK_POINTS - 1 ? lastIdx : Math.round(i * step);
    // Check if any skipped point in (prevPicked, idx] had a compaction marker
    let compacted = Boolean(rawPoints[idx].compacted);
    for (let k = prevPicked + 1; k < idx; k++) {
      if (rawPoints[k].compacted) {
        compacted = true;
        break;
      }
    }
    out.push({
      pct: Math.min(100, Number(((rawPoints[idx].tok / limitTokens) * 100).toFixed(1))),
      compacted,
    });
    prevPicked = idx;
  }
  return out;
}

function buildEmptyContext(conversationId) {
  return {
    available: false,
    conversationId: conversationId || null,
    model: 'Antigravity',
    modelRaw: null,
    usedTokens: 0,
    limitTokens: DEFAULT_CONTEXT_LIMIT,
    usedPercent: 0,
    cacheHitPercent: 0,
    avgCacheHitPercent: 0,
    outputTokens: 0,
    totalCacheSaved: 0,
    totalOutputTokens: 0,
    compactions: 0,
    burnRatePerTurn: 0,
    estTurnsLeft: null,
    sparkline: [],
    files: [],
    fileCounts: { changed: 0, read: 0, total: 0 },
    commands: [],
    turns: 0,
    toolCalls: 0,
    updatedAt: null,
  };
}

export function readLiveContext(conversationId, hintAppDataDir) {
  const found = findTranscriptPath(conversationId, hintAppDataDir);
  if (!found) return buildEmptyContext(conversationId);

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
      prevUsed: 0,
      totalPrompt: 0,
      totalCache: 0,
      totalOutput: 0,
      compactions: 0,
      pendingCompaction: false,
      recentDeltas: [],
      rawPoints: [],
      fileMap: new Map(),
      commands: [],
      seq: 0,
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

  let burnRatePerTurn = 0;
  if (st.recentDeltas.length > 0) {
    const sum = st.recentDeltas.reduce((a, b) => a + b, 0);
    burnRatePerTurn = Math.round(sum / st.recentDeltas.length);
  }
  const headroomToCompact = Math.max(0, Math.round(limitTokens * 0.85) - usedTokens);
  const estTurnsLeft = burnRatePerTurn > 500
    ? Math.max(0, Math.floor(headroomToCompact / burnRatePerTurn))
    : null;

  const allFiles = [...st.fileMap.values()].sort((a, b) => b.seq - a.seq);
  const changedFiles = [];
  const readFiles = [];
  for (let i = 0; i < allFiles.length; i++) {
    if (allFiles[i].status === 'read') readFiles.push(allFiles[i]);
    else changedFiles.push(allFiles[i]);
  }
  const mapFile = ({ path, name, dir, status, count, lastAt }) => ({
    path, name, dir, status, count, lastAt,
  });
  const files = [
    ...changedFiles.slice(0, 24),
    ...readFiles.slice(0, 18),
  ].map(mapFile);
  const changedCount = changedFiles.length;
  const readCount = readFiles.length;

  const commands = st.commands
    .slice(-MAX_COMMANDS)
    .reverse()
    .map(({ summary, cmd, fullCmd, at }) => ({ summary, cmd, fullCmd, at }));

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
    totalCacheSaved: st.totalCache,
    totalOutputTokens: st.totalOutput,
    compactions: st.compactions,
    burnRatePerTurn,
    estTurnsLeft,
    sparkline: buildSparkline(st.rawPoints, limitTokens),
    files,
    fileCounts: { changed: changedCount, read: readCount, total: allFiles.length },
    commands,
    turns: st.turns,
    toolCalls: st.toolCalls,
    updatedAt: Math.round(found.stat.mtimeMs),
  };

  if (tailCache.size > 12) tailCache.clear();
  tailCache.set(found.path, st);
  return st.result;
}
