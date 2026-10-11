import { watch, type FSWatcher } from 'node:fs';
import { classifyChange, normalizeChangedPath } from './changes.js';

/** Events collected before the watcher looks at them together, so a save that writes twice is one look. */
const CHANGE_DEBOUNCE_MS = 300;
/** More changed paths than this (a branch switch, a generator) are cheaper to find by walking the tree. */
const MAX_INCREMENTAL_PATHS = 200;
const IDLE_STOP_MS = 60_000;

export interface PendingBatch {
  paths: string[];
  full: boolean;
}

/**
 * Owns OS file watching, change debouncing, pending-path batching, and the idle shutdown timer.
 * Isolated from `CodeIndexService` so watching lifecycle can be reasoned about and tested independently.
 */
export class IndexWatcher {
  private watcher?: FSWatcher;
  private debounce?: ReturnType<typeof setTimeout>;
  private idle?: ReturnType<typeof setTimeout>;
  /** Changed paths a watcher reported and no pass has looked at yet. */
  private readonly pending = new Set<string>();
  /** Something changed that only a full pass can sort out. */
  private needFull = false;

  constructor(
    private readonly onFlush: () => void,
    private readonly onIdle: () => void,
  ) {}

  get active(): boolean {
    return this.watcher !== undefined;
  }

  get hasPending(): boolean {
    return this.pending.size > 0 || this.needFull;
  }

  get requiresFull(): boolean {
    return this.needFull;
  }

  /** Watch only recently used projects; idle handles close so abandoned chats do not leak workers. */
  start(root: string): void {
    clearTimeout(this.idle);
    this.idle = setTimeout(() => this.onIdle(), IDLE_STOP_MS);
    this.idle.unref();
    if (this.watcher) return;
    try {
      this.watcher = watch(root, { recursive: true }, (_event, filename) => this.noteChange(filename));
      this.watcher.unref();
      this.watcher.on('error', () => { this.watcher?.close(); this.watcher = undefined; });
    } catch { /* Retrieval still reconciles on every request if OS watching is unavailable. */ }
  }

  /** Remember what a file system event touched and look at it shortly, together with its neighbours. */
  noteChange(filename: string | null): void {
    if (filename === null) this.needFull = true;
    else {
      const kind = classifyChange(String(filename));
      if (kind === 'ignore') return;
      if (kind === 'rules') this.needFull = true;
      else this.pending.add(normalizeChangedPath(String(filename)));
    }
    this.scheduleFlush();
  }

  scheduleFlush(): void {
    clearTimeout(this.debounce);
    this.debounce = setTimeout(() => this.onFlush(), CHANGE_DEBOUNCE_MS);
    this.debounce.unref();
  }

  /** Drain pending changes and decide whether a full walk or a path pass is needed. */
  takeBatch(hasStamps: boolean): PendingBatch {
    const paths = [...this.pending];
    const full = this.needFull || !hasStamps || paths.length > MAX_INCREMENTAL_PATHS;
    this.pending.clear();
    this.needFull = false;
    return { paths, full };
  }

  clearPending(): void {
    this.pending.clear();
    this.needFull = false;
  }

  markNeedFull(): void {
    this.needFull = true;
  }

  stop(): void {
    clearTimeout(this.idle);
    clearTimeout(this.debounce);
    this.watcher?.close();
    this.watcher = undefined;
    this.pending.clear();
    this.needFull = false;
  }
}
