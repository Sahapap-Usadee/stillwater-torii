import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, join, resolve } from 'node:path';

export const DATA_DIR = process.env.STILLWATER_SANCTUARY_DATA_DIR
  ? resolve(process.env.STILLWATER_SANCTUARY_DATA_DIR)
  : join(homedir(), '.stillwater-sanctuary');

export const HOOK_STATE_PATH = join(DATA_DIR, 'hook-state.json');
export const SANCTUARY_PREFS_PATH = join(DATA_DIR, 'sanctuary.json');

// Internal/housekeeping tools filtered from the developer-facing Live Activity feed
const META_TOOLS = new Set([
  'update_focus',
  'update_steps',
  'manage_task',
  'manage_subagents',
  'list_plugin_accounts',
  'schedule',
]);

const jsonMtimeCache = new Map();

export function ensureDataDir() {
  mkdirSync(DATA_DIR, { recursive: true });
}

export function readJsonSafe(filePath, fallback = null) {
  try {
    return JSON.parse(readFileSync(filePath, 'utf8'));
  } catch {
    return fallback;
  }
}

// Fast mtime+size cached JSON reader: 0 disk reads and 0 JSON.parse calls when file is unchanged
export function readJsonCached(filePath, fallback = null) {
  let st;
  try {
    st = statSync(filePath);
  } catch {
    jsonMtimeCache.delete(filePath);
    return fallback;
  }
  const hit = jsonMtimeCache.get(filePath);
  if (hit && hit.mtimeMs === st.mtimeMs && hit.size === st.size) {
    return hit.value;
  }
  try {
    const value = JSON.parse(readFileSync(filePath, 'utf8'));
    if (jsonMtimeCache.size > 32) jsonMtimeCache.clear();
    jsonMtimeCache.set(filePath, { mtimeMs: st.mtimeMs, size: st.size, value });
    return value;
  } catch {
    jsonMtimeCache.delete(filePath);
    return fallback;
  }
}

export function invalidateJsonCache(filePath) {
  if (filePath) jsonMtimeCache.delete(filePath);
  else jsonMtimeCache.clear();
}

export function writeJsonAtomic(filePath, data) {
  ensureDataDir();
  const tmp = `${filePath}.${process.pid}.${randomUUID().slice(0, 8)}.tmp`;
  writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n', { mode: 0o600 });
  renameSync(tmp, filePath);
  jsonMtimeCache.delete(filePath);
}

export function cleanToolName(rawName) {
  if (typeof rawName !== 'string' || !rawName) return null;
  return rawName
    .toLowerCase()
    .replace(/^(?:client:|mcp:[^:]+:|default_api:|cortex_step_type_)+/, '');
}

export function classifyTool(rawName) {
  const clean = cleanToolName(rawName);
  if (!clean) return { tool: null, phase: 'thinking', isMeta: false };
  if (META_TOOLS.has(clean)) {
    return { tool: clean, phase: 'thinking', isMeta: true };
  }
  if (/read|view|list|find|grep|search|glob|inspect|status|log|query|get_/.test(clean)) {
    return { tool: clean, phase: 'reading', isMeta: false };
  }
  if (/run_|exec|command|terminal|shell|test|build|deploy|browser|workflow/.test(clean)) {
    return { tool: clean, phase: 'running', isMeta: false };
  }
  if (/write|edit|patch|replace|create|delete|save|format|fix|generate/.test(clean)) {
    return { tool: clean, phase: 'coding', isMeta: false };
  }
  return { tool: clean, phase: 'coding', isMeta: false };
}

function parseToolArgs(rawArgs) {
  if (!rawArgs) return {};
  if (typeof rawArgs === 'object') return rawArgs;
  if (typeof rawArgs === 'string') {
    try {
      const parsed = JSON.parse(rawArgs);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }
  return {};
}

export function unwrapArgString(val) {
  if (typeof val !== 'string') return '';
  let s = val.trim();
  if (!s) return '';
  // Antigravity transcript.jsonl double-encodes string args as JSON literals (e.g. "\"/path/README.md\"")
  if (s.startsWith('"')) {
    try {
      const parsed = JSON.parse(s);
      if (typeof parsed === 'string') return parsed.trim();
    } catch {
      // Handle truncated JSON strings gracefully
      s = s.slice(1);
      if (s.endsWith('"') && !s.endsWith('\\"')) s = s.slice(0, -1);
      s = s.replace(/\\n/g, '\n').replace(/\\t/g, '\t').replace(/\\"/g, '"').replace(/\\\\/g, '\\');
      return s.trim();
    }
  }
  return s;
}

export function unwrapArgBool(val) {
  if (typeof val === 'boolean') return val;
  if (typeof val === 'string') return unwrapArgString(val).toLowerCase() === 'true';
  return false;
}

function truncate(str, max) {
  const s = String(str || '').replace(/\s+/g, ' ').trim();
  if (s.length <= max) return s;
  return `${s.slice(0, Math.max(1, max - 1))}…`;
}

export function describeToolCall(rawName, rawArgs) {
  const clean = cleanToolName(rawName);
  if (!clean) return 'Running step';
  const args = parseToolArgs(rawArgs);
  const filePath = unwrapArgString(
    args.Path || args.path || args.TargetFile || args.targetFile ||
    args.AbsolutePath || args.DirectoryPath || args.SearchPath || ''
  );
  const fileName = filePath ? basename(filePath) : '';

  if (clean === 'edit_file' || clean === 'replace_file_content' || clean === 'multi_replace_file_content') {
    return fileName ? `Edited ${truncate(fileName, 28)}` : 'Edited file';
  }
  if (clean === 'write_file' || clean === 'write_to_file') {
    const verb = unwrapArgBool(args.Overwrite) ? 'Updated' : 'Created';
    return fileName ? `${verb} ${truncate(fileName, 26)}` : `${verb} file`;
  }
  if (clean === 'read_file' || clean === 'view_file' || clean === 'view_file_outline' || clean === 'view_code_item') {
    return fileName ? `Read ${truncate(fileName, 30)}` : 'Read file';
  }
  if (clean === 'run_command') {
    const summary = unwrapArgString(args.toolSummary);
    if (summary) return truncate(summary, 36);
    const cmdLine = unwrapArgString(args.CommandLine).split('\n')[0].trim();
    if (cmdLine) return `Ran ${truncate(cmdLine, 30)}`;
    return 'Ran command';
  }
  if (clean === 'search_web') {
    const q = unwrapArgString(args.query);
    return q ? `Searched "${truncate(q, 24)}"` : 'Searched web';
  }
  if (clean === 'grep_search' || clean === 'search_code' || clean === 'search_graph' || clean === 'find_by_name') {
    const q = unwrapArgString(args.Query || args.Pattern || args.name_pattern || args.query) || fileName;
    return q ? `Searched ${truncate(String(q), 26)}` : 'Searched codebase';
  }
  if (clean === 'invoke_subagent') {
    const role = unwrapArgString(args.Role || args.TypeName) || 'subagent';
    return `Agent · ${truncate(role, 26)}`;
  }
  if (clean === 'call_mcp_tool') {
    const tool = unwrapArgString(args.ToolName || args.ServerName) || 'tool';
    return `MCP · ${truncate(tool, 28)}`;
  }
  return truncate(clean.replace(/_/g, ' ').replace(/^\w/, c => c.toUpperCase()), 34);
}

function didFail(payload) {
  const exitCode = payload?.exitCode ?? payload?.exitStatus ?? payload?.toolResult?.exitCode;
  return Boolean(
    payload?.error ||
    payload?.toolResult?.error ||
    payload?.canceled === true ||
    payload?.cancelled === true ||
    (exitCode !== undefined && exitCode !== null && exitCode !== '' && Number.isFinite(Number(exitCode)) && Number(exitCode) !== 0)
  );
}

function inferAppDataDir(payload) {
  for (const p of [payload?.transcriptPath, payload?.artifactDirectoryPath, process.env.ANTIGRAVITY_APP_DATA_DIR]) {
    if (typeof p === 'string' && p.includes('/brain/')) {
      return p.slice(0, p.indexOf('/brain/'));
    }
  }
  return process.env.ANTIGRAVITY_APP_DATA_DIR || null;
}

export function applyHookEvent(payload, prev = {}, now = Date.now()) {
  const event = String(payload?.hookEventName || '');
  const convId = payload?.conversationId ?? payload?.conversation_id ?? prev?.conversationId ?? null;
  const appDataDir = inferAppDataDir(payload) || prev?.appDataDir || null;
  const modelName = payload?.modelName || prev?.modelName || null;
  const eventId = randomUUID();
  const tc = payload?.toolCall || {};
  const { tool, phase, isMeta } = classifyTool(tc.name);
  const richLabel = tc.name ? describeToolCall(tc.name, tc.arguments ?? tc.args ?? tc.input) : null;

  const history = Array.isArray(prev?.recentEvents) ? prev.recentEvents.slice(-11) : [];
  const next = {
    conversationId: convId,
    appDataDir,
    modelName,
    event,
    eventId,
    state: 'idle',
    tool: isMeta ? (prev?.tool ?? null) : (tool || (event === 'PreToolUse' ? null : prev?.tool ?? null)),
    actionLabel: isMeta ? (prev?.actionLabel ?? null) : (richLabel || (event === 'PreToolUse' ? null : prev?.actionLabel ?? null)),
    updatedAt: now,
    turnStartedAt: prev?.turnStartedAt ?? null,
    turnToolCount: prev?.turnToolCount ?? 0,
    completedTurns: prev?.completedTurns ?? 0,
    lastStopEventId: prev?.lastStopEventId ?? null,
    lastStopAt: prev?.lastStopAt ?? null,
    errorUntil: prev?.errorUntil && prev.errorUntil > now ? prev.errorUntil : null,
    doneUntil: prev?.doneUntil && prev.doneUntil > now ? prev.doneUntil : null,
    recentEvents: history,
  };

  const pushLog = (label, kind) => {
    if (!label) return;
    const tail = history[history.length - 1];
    // Collapse back-to-back duplicate labels within 2.5s to keep the feed clean
    if (tail && tail.label === label && now - tail.at < 2500) {
      next.recentEvents = [...history.slice(0, -1), { at: now, label, kind }];
      return;
    }
    next.recentEvents = [...history, { at: now, label, kind }].slice(-12);
  };

  switch (event) {
    case 'SessionStart':
      next.state = 'idle';
      next.tool = null;
      next.actionLabel = null;
      next.turnStartedAt = null;
      next.turnToolCount = 0;
      next.errorUntil = null;
      pushLog('Session opened', 'session');
      break;

    case 'PreInvocation':
      next.state = 'thinking';
      next.actionLabel = 'Reflecting on prompt';
      next.turnStartedAt = prev?.turnStartedAt || now;
      next.errorUntil = null;
      next.doneUntil = null;
      pushLog('Reflecting on prompt', 'thinking');
      break;

    case 'PreToolUse':
      next.turnStartedAt = prev?.turnStartedAt || now;
      next.turnToolCount = (prev?.turnToolCount ?? 0) + 1;
      next.doneUntil = null;
      if (isMeta) {
        next.state = prev?.state && prev.state !== 'idle' && prev.state !== 'done' ? prev.state : 'thinking';
      } else {
        next.state = phase;
        next.tool = tool;
        next.actionLabel = richLabel || 'Running step';
        pushLog(next.actionLabel, phase);
      }
      break;

    case 'PostToolUse':
    case 'PostInvocation': {
      const failed = didFail(payload);
      if (failed) {
        next.state = 'error';
        next.errorUntil = now + 4500;
        const failLabel = richLabel ? `Failed · ${richLabel}` : (tool ? `Issue in ${tool}` : 'Step failed');
        next.actionLabel = failLabel;
        pushLog(failLabel, 'error');
      } else {
        next.state = prev?.state && prev.state !== 'idle' && prev.state !== 'done' ? prev.state : 'thinking';
      }
      break;
    }

    case 'Stop': {
      const failed = didFail(payload);
      next.turnStartedAt = null;
      next.turnToolCount = 0;
      next.tool = null;
      next.lastStopEventId = eventId;
      next.lastStopAt = now;
      if (failed) {
        next.state = 'error';
        next.errorUntil = now + 5000;
        next.actionLabel = 'Turn interrupted';
        pushLog('Turn interrupted', 'error');
      } else {
        next.state = 'done';
        next.doneUntil = now + 7500;
        next.completedTurns = (prev?.completedTurns ?? 0) + 1;
        next.actionLabel = 'Turn complete';
        pushLog('Turn complete', 'done');
      }
      break;
    }

    default:
      next.state = prev?.state || 'idle';
      break;
  }

  return next;
}

// Direct CLI execution when invoked by Antigravity hooks.json
if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    const raw = readFileSync(0, 'utf8').trim();
    if (!raw) process.exit(0);
    const payload = JSON.parse(raw);
    const prev = readJsonSafe(HOOK_STATE_PATH, {});
    const updated = applyHookEvent(payload, prev, Date.now());
    writeJsonAtomic(HOOK_STATE_PATH, updated);
    if (updated.event === 'Stop' && updated.state === 'done') {
      const prefs = readJsonSafe(SANCTUARY_PREFS_PATH, {});
      writeJsonAtomic(SANCTUARY_PREFS_PATH, {
        ...prefs,
        sessionsCompleted: (prefs.sessionsCompleted || 0) + 1,
        lastSessionAt: updated.updatedAt,
      });
    }
  } catch {
    // Hooks must never block or fail the host agent turn.
  }
}
