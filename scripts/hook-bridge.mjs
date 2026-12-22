import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

export const DATA_DIR = process.env.STILLWATER_SANCTUARY_DATA_DIR
  ? resolve(process.env.STILLWATER_SANCTUARY_DATA_DIR)
  : join(homedir(), '.stillwater-sanctuary');

export const HOOK_STATE_PATH = join(DATA_DIR, 'hook-state.json');
export const SANCTUARY_PREFS_PATH = join(DATA_DIR, 'sanctuary.json');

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

export function writeJsonAtomic(filePath, data) {
  ensureDataDir();
  const tmp = `${filePath}.${process.pid}.${randomUUID().slice(0, 8)}.tmp`;
  writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n', { mode: 0o600 });
  renameSync(tmp, filePath);
}

export function classifyTool(rawName) {
  if (typeof rawName !== 'string' || !rawName) return { tool: null, phase: 'thinking' };
  const clean = rawName
    .toLowerCase()
    .replace(/^(?:client:|mcp:[^:]+:|default_api:|cortex_step_type_)+/, '');
  if (/read|view|list|find|grep|search|glob|inspect|status|log|query|get_/.test(clean)) {
    return { tool: clean, phase: 'reading' };
  }
  if (/run_|exec|command|terminal|shell|test|build|deploy|browser/.test(clean)) {
    return { tool: clean, phase: 'running' };
  }
  if (/write|edit|patch|replace|create|delete|save|format|fix|generate/.test(clean)) {
    return { tool: clean, phase: 'coding' };
  }
  return { tool: clean, phase: 'coding' };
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
  const { tool, phase } = classifyTool(payload?.toolCall?.name);

  const history = Array.isArray(prev?.recentEvents) ? prev.recentEvents.slice(-7) : [];
  const next = {
    conversationId: convId,
    appDataDir,
    modelName,
    event,
    eventId,
    state: 'idle',
    tool: tool || (event === 'PreToolUse' ? null : prev?.tool ?? null),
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
    next.recentEvents = [...history, { at: now, label, kind }].slice(-8);
  };

  switch (event) {
    case 'SessionStart':
      next.state = 'idle';
      next.tool = null;
      next.turnStartedAt = null;
      next.turnToolCount = 0;
      next.errorUntil = null;
      pushLog('Session opened', 'session');
      break;

    case 'PreInvocation':
      next.state = 'thinking';
      next.turnStartedAt = prev?.turnStartedAt || now;
      next.errorUntil = null;
      next.doneUntil = null;
      pushLog('Reflecting on prompt', 'thinking');
      break;

    case 'PreToolUse':
      next.state = phase;
      next.tool = tool;
      next.turnStartedAt = prev?.turnStartedAt || now;
      next.turnToolCount = (prev?.turnToolCount ?? 0) + 1;
      next.doneUntil = null;
      pushLog(tool ? `Using ${tool}` : 'Running step', phase);
      break;

    case 'PostToolUse':
    case 'PostInvocation': {
      const failed = didFail(payload);
      if (failed) {
        next.state = 'error';
        next.errorUntil = now + 4500;
        pushLog(tool ? `Issue in ${tool}` : 'Step failed', 'error');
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
        pushLog('Turn interrupted', 'error');
      } else {
        next.state = 'done';
        next.doneUntil = now + 7500;
        next.completedTurns = (prev?.completedTurns ?? 0) + 1;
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
    // Quietly increment persistent Sanctuary completed sessions on clean Stop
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
