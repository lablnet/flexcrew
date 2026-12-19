/**
 * The local connection other programs on this computer use to give Flex Pilot tasks: the command
 * line (`flexcrew pilot`) and AI agents through `flexcrew pilot mcp`. Pure and free of Node
 * imports: the requests, their checks and the answers. The server (`remoteServer.ts`) and client
 * (`remoteClient.ts`) carry them as one JSON line each way.
 *
 * What a program may do is small on purpose: start a task (never in Take over, whose consent is a
 * click in the bar), ask how it is going, wait for it, and stop it. Questions about risky steps
 * are answered in the bar by the user, never over this connection.
 */

import { externalPilotRequest, type ExternalPilotMode } from '../session/externalRequest.js';
import type { PilotPhase } from '../session/pilotSession.js';

export const REMOTE_LIMITS = {
  /** Longest request or answer line. */
  lineBytes: 64 * 1024,
  /** Longest a `wait` may block. */
  waitMs: 10 * 60_000,
  idChars: 128,
  /** Programs connected at once. */
  connections: 8,
} as const;

export type RemoteRequest =
  | { op: 'run'; task: string; mode: ExternalPilotMode; app: string | null }
  | { op: 'status'; id: string | null }
  | { op: 'wait'; id: string; timeoutMs: number }
  | { op: 'stop' };

/** How a task is going, as a program is told. */
export type RemoteStatus =
  | { state: 'idle' }
  | { state: 'unknown'; id: string }
  | { state: 'running'; id: string; task: string; mode: string; app: string | null; phase: PilotPhase; steps: number; waitingForYou: boolean }
  | { state: 'finished'; id: string; task: string; status: string; summary: string; steps: number };

export type RemoteResponse = { ok: true; value: unknown } | { ok: false; error: string };

export type ParsedRemoteRequest = { ok: true; request: RemoteRequest } | { ok: false; error: string };

function idOf(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 && value.length <= REMOTE_LIMITS.idChars && /^[\w-]+$/.test(value) ? value : null;
}

/** Read one request a program sent; only the known fields of each operation are read. */
export function parseRemoteRequest(raw: unknown): ParsedRemoteRequest {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return { ok: false, error: 'invalid request' };
  const r = raw as Record<string, unknown>;
  switch (r.op) {
    case 'run': {
      const request = externalPilotRequest(r);
      return request.ok ? { ok: true, request: { op: 'run', task: request.task, mode: request.mode, app: request.app } } : { ok: false, error: request.error };
    }
    case 'status': {
      if (r.id === undefined || r.id === null) return { ok: true, request: { op: 'status', id: null } };
      const id = idOf(r.id);
      return id ? { ok: true, request: { op: 'status', id } } : { ok: false, error: 'invalid task id' };
    }
    case 'wait': {
      const id = idOf(r.id);
      if (!id) return { ok: false, error: 'invalid task id' };
      const timeoutMs = typeof r.timeoutMs === 'number' && Number.isFinite(r.timeoutMs) ? Math.max(0, Math.min(REMOTE_LIMITS.waitMs, Math.round(r.timeoutMs))) : REMOTE_LIMITS.waitMs;
      return { ok: true, request: { op: 'wait', id, timeoutMs } };
    }
    case 'stop':
      return { ok: true, request: { op: 'stop' } };
    default:
      return { ok: false, error: 'unknown operation' };
  }
}

/** Phases in which a run is not working any more. */
const ENDED: ReadonlySet<PilotPhase> = new Set(['idle', 'done', 'error']);

/** What the run going on now and the finished run recorded for `id` look like to a program. */
export function remoteStatusOf(
  id: string | null,
  view: { id: string; task: string; mode: string; app: string | null; phase: PilotPhase; steps: number } | null,
  record: { id: string; task: string; status: string; summary: string; actions: number } | null,
): RemoteStatus {
  if (view && (id === null || view.id === id) && !ENDED.has(view.phase)) {
    return { state: 'running', id: view.id, task: view.task, mode: view.mode, app: view.app, phase: view.phase, steps: view.steps, waitingForYou: view.phase === 'confirming' };
  }
  if (id === null) return { state: 'idle' };
  if (record && record.id === id) return { state: 'finished', id, task: record.task, status: record.status, summary: record.summary, steps: record.actions };
  return { state: 'unknown', id };
}
