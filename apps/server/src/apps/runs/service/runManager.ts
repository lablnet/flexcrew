import { ApiError } from '../../../core/errors/ApiError.js';

/** `delta`: live text; `message`: a persisted chat message; `title`: chat renamed; `done`/`error`: terminal. */
export type RunEventType = 'delta' | 'message' | 'title' | 'done' | 'error' | 'interaction';

export interface RunEvent {
  /** Monotonic per run; clients resume with `Last-Event-ID`. */
  id: number;
  type: RunEventType;
  data: unknown;
}

const TERMINAL: readonly RunEventType[] = ['done', 'error'];
/** How long a finished run's events stay available for late or reconnecting subscribers. */
const RETENTION_MS = 5 * 60_000;

export class ActiveRun {
  readonly events: RunEvent[] = [];
  readonly abort = new AbortController();
  private readonly listeners = new Set<(event: RunEvent) => void>();
  finished = false;
  /** Called for every event, in order. Used to persist the stream so other instances can serve it. */
  onEvent?: (event: RunEvent) => void;
  /** Resolves once every event emitted so far is durable (set by the persister). */
  persisted?: () => Promise<void>;

  constructor(readonly id: string, readonly chatId: string, readonly userId: string) {}

  emit(type: RunEventType, data: unknown): void {
    if (this.finished) return;
    const event: RunEvent = { id: this.events.length + 1, type, data };
    this.events.push(event);
    if (TERMINAL.includes(type)) this.finished = true;
    this.onEvent?.(event);
    for (const listener of this.listeners) listener(event);
  }

  /** Replays events after `afterId`, then streams live ones. Returns an unsubscribe function. */
  subscribe(afterId: number, listener: (event: RunEvent) => void): () => void {
    for (const event of this.events) if (event.id > afterId) listener(event);
    if (this.finished) return () => {};
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }
}

/**
 * In-memory registry of agent runs on this instance. A run keeps going when the browser disconnects;
 * clients re-attach with `Last-Event-ID`. When the API is scaled beyond one instance, swap this for a
 * shared event bus (Redis/Postgres LISTEN); the rest of the code only sees this interface.
 */
export class RunManager {
  private readonly runs = new Map<string, ActiveRun>();

  constructor(private readonly maxPerUser: number) {}

  /** Registers a run, enforcing one active run per chat and a per-user concurrency cap. */
  register(id: string, chatId: string, userId: string): ActiveRun {
    let perUser = 0;
    for (const run of this.runs.values()) {
      if (run.finished) continue;
      if (run.chatId === chatId) throw ApiError.conflict('This chat is already working on a reply');
      if (run.userId === userId) perUser += 1;
    }
    if (perUser >= this.maxPerUser) throw new ApiError('Too many runs in progress. Wait for one to finish.', 429, 'too_many_runs');

    const run = new ActiveRun(id, chatId, userId);
    this.runs.set(id, run);
    return run;
  }

  /** The user's unfinished run for this chat, if any (lets a reloaded page re-attach to the stream). */
  activeForChat(chatId: string, userId: string): ActiveRun | null {
    for (const run of this.runs.values()) if (!run.finished && run.chatId === chatId && run.userId === userId) return run;
    return null;
  }

  /** A run the user owns that is on this instance, or null (it may still exist on another instance). */
  find(id: string, userId: string): ActiveRun | null {
    const run = this.runs.get(id);
    return run && run.userId === userId ? run : null;
  }

  /** Runs currently owned by this instance. */
  activeRuns(): ActiveRun[] {
    return [...this.runs.values()].filter((run) => !run.finished);
  }

  /** A run the user owns, or 404 (other users' runs look like missing ones). */
  get(id: string, userId: string): ActiveRun {
    const run = this.runs.get(id);
    if (!run || run.userId !== userId) throw ApiError.notFound('Run not found');
    return run;
  }

  cancel(id: string, userId: string): void {
    const run = this.get(id, userId);
    if (!run.finished) run.abort.abort();
  }

  /** Drops a finished run after the retention window. */
  retire(run: ActiveRun): void {
    setTimeout(() => this.runs.delete(run.id), RETENTION_MS).unref();
  }

  /** Aborts everything on shutdown so no run outlives its process. */
  abortAll(): void {
    for (const run of this.runs.values()) run.abort.abort();
  }

  /** Resolves when no run is unfinished, or after `timeoutMs`. Lets shutdown finish saving aborted runs before closing the database. */
  async drain(timeoutMs: number): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    while (this.activeRuns().length > 0 && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 50));
  }
}
