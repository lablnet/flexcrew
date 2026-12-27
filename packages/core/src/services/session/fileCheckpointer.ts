import * as fs from 'fs';
import * as path from 'path';
import {
  MemorySaver,
  Checkpoint,
  CheckpointMetadata,
  CheckpointTuple,
} from '@langchain/langgraph';
import { RunnableConfig } from '@langchain/core/runnables';
import { getLanggraphDir } from '../../paths/flexcrewPaths.js';

interface PersistedState {
  storage: Record<string, Record<string, Record<string, [string, string, string | undefined]>>>;
  writes: Record<string, Record<string, [string, string, string]>>;
}

function encodeBinary(data: Uint8Array): string {
  return Buffer.from(data).toString('base64');
}

function decodeBinary(data: string): Uint8Array {
  return new Uint8Array(Buffer.from(data, 'base64'));
}

/**
 * LangGraph checkpointer with on-disk persistence under ~/.flexcrew/projects/<slug>/langgraph/.
 */
export class FileCheckpointSaver extends MemorySaver {
  private stateFile?: string;
  /**
   * Chats whose checkpoints must not reach the disk: a chat opened with history off, or incognito.
   * One store is shared by every chat of a project, so this is decided per chat (thread), never for
   * the whole store. Each maps to what that chat had saved before (empty for a new chat), which keeps
   * being written so a chat that turns history off keeps its earlier checkpoints, as its transcript does.
   */
  private readonly memoryOnly = new Map<string, Pick<PersistedState, 'storage' | 'writes'>>();

  constructor(private readonly projectRoot: string, persistToDisk = true) {
    super();
    this.setPersistence(persistToDisk);
    if (persistToDisk) this.hydrate();
  }

  /** Keep checkpoints in memory when history is off, including after changing the setting. */
  setPersistence(enabled: boolean): void {
    this.preparePersistence(enabled)();
  }

  /** Resolve the checkpoint path before committing a settings change. */
  preparePersistence(enabled: boolean): () => void {
    const stateFile = enabled ? path.join(getLanggraphDir(this.projectRoot), 'checkpoints.json') : undefined;
    return () => { this.stateFile = stateFile; };
  }

  /**
   * From now on, keep `threadId`'s new checkpoints in memory only. What it already saved stays on disk
   * as it is. Lasts for the life of this store; `deleteThread` removes the chat altogether.
   */
  keepInMemory(threadId: string): void {
    if (this.memoryOnly.has(threadId)) return;
    const saved = this.encode(id => id === threadId);
    this.memoryOnly.set(threadId, saved);
  }

  /** The thread a pending-writes key belongs to. LangGraph keys them by `JSON.stringify([thread, ns, id])`. */
  private static threadOfWriteKey(key: string): string | undefined {
    try {
      const parsed: unknown = JSON.parse(key);
      return Array.isArray(parsed) && typeof parsed[0] === 'string' ? parsed[0] : undefined;
    } catch {
      return undefined;
    }
  }

  private hydrate(): void {
    if (!this.stateFile || !fs.existsSync(this.stateFile)) return;
    try {
      const raw = fs.readFileSync(this.stateFile, { encoding: 'utf-8' });
      const parsed = JSON.parse(raw) as PersistedState;

      for (const [threadId, nsMap] of Object.entries(parsed.storage || {})) {
        this.storage[threadId] = this.storage[threadId] || Object.create(null);
        for (const [ns, cpMap] of Object.entries(nsMap)) {
          this.storage[threadId][ns] = this.storage[threadId][ns] || Object.create(null);
          for (const [cpId, tuple] of Object.entries(cpMap)) {
            const [checkpoint, metadata, parentId] = tuple;
            this.storage[threadId][ns][cpId] = [
              decodeBinary(checkpoint),
              decodeBinary(metadata),
              parentId,
            ];
          }
        }
      }

      for (const [key, writeMap] of Object.entries(parsed.writes || {})) {
        this.writes[key] = Object.create(null);
        for (const [taskKey, tuple] of Object.entries(writeMap)) {
          const [taskId, channel, value] = tuple;
          this.writes[key][taskKey] = [taskId, channel, decodeBinary(value)];
        }
      }
    } catch {
      // start fresh on corrupt state
    }
  }

  private persist(): void {
    if (!this.stateFile) return;
    const { storage, writes } = this.encode(threadId => !this.memoryOnly.has(threadId));
    // Memory-only chats are written as they were when they became memory-only.
    for (const saved of this.memoryOnly.values()) {
      Object.assign(storage, saved.storage);
      Object.assign(writes, saved.writes);
    }
    fs.writeFileSync(
      this.stateFile,
      JSON.stringify({ storage, writes }, null, 2),
      { encoding: 'utf-8' }
    );
  }

  /** The persisted form of the threads `include` accepts. */
  private encode(include: (threadId: string) => boolean): Pick<PersistedState, 'storage' | 'writes'> {
    const storage: PersistedState['storage'] = {};
    for (const [threadId, nsMap] of Object.entries(this.storage)) {
      if (!include(threadId)) continue;
      storage[threadId] = {};
      for (const [ns, cpMap] of Object.entries(nsMap)) {
        storage[threadId][ns] = {};
        for (const [cpId, tuple] of Object.entries(cpMap)) {
          const [checkpoint, metadata, parentId] = tuple;
          storage[threadId][ns][cpId] = [
            encodeBinary(checkpoint),
            encodeBinary(metadata),
            parentId,
          ];
        }
      }
    }

    const writes: PersistedState['writes'] = {};
    for (const [key, writeMap] of Object.entries(this.writes)) {
      const thread = FileCheckpointSaver.threadOfWriteKey(key);
      if (thread !== undefined && !include(thread)) continue;
      writes[key] = {};
      for (const [taskKey, tuple] of Object.entries(writeMap)) {
        const [taskId, channel, value] = tuple;
        writes[key][taskKey] = [taskId, channel, encodeBinary(value)];
      }
    }
    return { storage, writes };
  }

  override async put(
    config: RunnableConfig,
    checkpoint: Checkpoint,
    metadata: CheckpointMetadata
  ): Promise<RunnableConfig> {
    const result = await super.put(config, checkpoint, metadata);
    this.persist();
    return result;
  }

  override async putWrites(
    config: RunnableConfig,
    writes: Parameters<MemorySaver['putWrites']>[1],
    taskId: string
  ): Promise<void> {
    await super.putWrites(config, writes, taskId);
    this.persist();
  }

  override async deleteThread(threadId: string): Promise<void> {
    await super.deleteThread(threadId);
    // A deleted chat leaves nothing, including what it saved before history was turned off.
    this.memoryOnly.delete(threadId);
    this.persist();
  }

  async listSnapshots(
    threadId: string,
    limit = 20
  ): Promise<Array<{ id: string; createdAt: string; label: string }>> {
    const config: RunnableConfig = { configurable: { thread_id: threadId } };
    const out: Array<{ id: string; createdAt: string; label: string }> = [];
    for await (const tuple of this.list(config, { limit })) {
      const id = tuple.checkpoint.id;
      const createdAt = tuple.checkpoint.ts;
      const label = String(tuple.metadata?.source || 'step');
      out.push({ id, createdAt, label });
    }
    return out;
  }

  async getTupleAt(threadId: string, checkpointId: string): Promise<CheckpointTuple | undefined> {
    return this.getTuple({
      configurable: { thread_id: threadId, checkpoint_id: checkpointId },
    });
  }
}
