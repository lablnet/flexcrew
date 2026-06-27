import { randomUUID } from 'node:crypto';
import { RemoveMessage, type BaseMessage } from '@langchain/core/messages';
import { REMOVE_ALL_MESSAGES } from '@langchain/langgraph';
import type { AgentRuntime } from '../../types/agent_runtime.js';
import type { MessageAttachment } from '../../types/attachment.js';
import { graphConfig } from '../graph/config.js';
import {
  BranchError, emptyBranchStore, ensureMessageIds, startEdit, switchVersion, type BranchStore,
} from '../../services/session/conversationBranches.js';

/**
 * Editing a sent message and switching between its versions, at the agent level.
 *
 * The agent keeps its conversation in two places that must agree: `context.state.messages` (what is
 * saved and shown) and the LangGraph thread state (what the model sees; it only ever merges by id and
 * never forgets a message). So every change replaces both, and the saved copy is written atomically
 * together with the branch store.
 */

type BranchPersistence = {
  getBranches?(name: string): Promise<BranchStore> | BranchStore;
  saveBranched?(name: string, messages: BaseMessage[], branches: BranchStore): Promise<void> | void;
};

function persistence(agent: AgentRuntime): BranchPersistence {
  return (agent.storageProvider?.sessions ?? agent.sessionStore) as BranchPersistence;
}

/** Editing needs saved history: versions live next to the saved conversation. */
function assertCanBranch(agent: AgentRuntime): Required<BranchPersistence> {
  if (!agent.config.persistHistory) {
    throw new BranchError('history-disabled', 'Turn on “Save conversation history” in Settings to edit messages and keep their versions.');
  }
  const store = persistence(agent);
  if (!store.getBranches || !store.saveBranched) {
    throw new BranchError('history-disabled', 'This storage backend does not support editing messages.');
  }
  return store as Required<BranchPersistence>;
}

/**
 * Makes the graph's thread state exactly `messages`. A plain update would only merge by id and leave
 * removed messages in the model's context, so everything is cleared first. If that is not possible the
 * thread is dropped, so the next turn starts clean from the messages the caller passes in.
 */
export async function replaceGraphMessages(agent: AgentRuntime, messages: BaseMessage[]): Promise<void> {
  try {
    await agent.graph.updateState(graphConfig(agent), { messages: [new RemoveMessage({ id: REMOVE_ALL_MESSAGES }), ...messages] });
  } catch (error) {
    try {
      await agent.checkpointer.deleteThread(agent.sessionName);
    } catch {
      throw new Error('Could not reset the conversation state.', { cause: error });
    }
  }
}

/** The chat's edited-message versions (empty when it was never edited or history is off). */
export async function loadBranchStore(agent: AgentRuntime): Promise<BranchStore> {
  if (!agent.config.persistHistory) return emptyBranchStore();
  const store = persistence(agent);
  return store.getBranches ? await store.getBranches(agent.sessionName) : emptyBranchStore();
}

/**
 * Replaces the conversation with `next` and its branch store: graph state first (cheap to undo), then
 * the atomic save, then memory. If the save fails the graph is put back, so nothing is half-applied.
 */
async function commit(agent: AgentRuntime, previous: BaseMessage[], next: BaseMessage[], nextStore: BranchStore): Promise<void> {
  const store = assertCanBranch(agent);
  await replaceGraphMessages(agent, next);
  try {
    await store.saveBranched(agent.sessionName, next, nextStore);
  } catch (error) {
    await replaceGraphMessages(agent, previous).catch(() => { /* the next turn re-seeds the graph from saved history */ });
    throw error;
  }
  agent.context.state.messages = next;
}

export interface MessageEdit {
  /** Id the replacement user message must be given (pass it as `messageId` when re-sending). */
  newMessageId: string;
  store: BranchStore;
  /** Attachments the original message carried, to re-send with the edit. */
  attachments?: MessageAttachment[];
}

/**
 * Starts a new version of a user message: the current version (that message and everything after
 * it) is kept as an alternative, and the conversation is cut back to what came before. The caller
 * then sends the edited text with `newMessageId`; the agent answers it as a fresh turn.
 */
export async function beginMessageEdit(agent: AgentRuntime, messageId: string): Promise<MessageEdit> {
  assertCanBranch(agent);
  // Same check the turn makes first: failing after the edit was saved would leave an empty version.
  if (agent.config.maxBudgetUsd && agent.budget.isOverBudget(agent.config.maxBudgetUsd)) {
    throw new Error(`Budget limit reached: ${agent.budget.summary()}`);
  }
  const previous = agent.context.state.messages;
  ensureMessageIds(previous);
  const newMessageId = randomUUID();
  const edit = startEdit(previous, await loadBranchStore(agent), messageId, newMessageId);
  const original = previous.find(message => message.id === messageId);
  const attachments = original?.additional_kwargs?.attachments as MessageAttachment[] | undefined;
  await commit(agent, previous, edit.messages, edit.store);
  return { newMessageId, store: edit.store, ...(attachments?.length ? { attachments } : {}) };
}

/** Shows another version of an edited message, together with the conversation that followed it. */
export async function switchMessageVersion(agent: AgentRuntime, forkId: string, index: number): Promise<BranchStore> {
  assertCanBranch(agent);
  const previous = agent.context.state.messages;
  ensureMessageIds(previous);
  const result = switchVersion(previous, await loadBranchStore(agent), forkId, index);
  if (result.messages === previous) return result.store; // already the active version
  await commit(agent, previous, result.messages, result.store);
  return result.store;
}
