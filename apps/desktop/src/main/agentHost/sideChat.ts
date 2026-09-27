import { randomUUID } from 'node:crypto';
import type { BaseAgent } from '@flexcrew/core/agent/BaseAgent.js';
import { bindFinanceWorkspace, clearFinanceWorkspace, getFinanceStore } from '@flexcrew/core';
import type { SideChatEvent, SideChatRequest } from '../../shared/types/sideChat.js';
import { validateExistingAttachments } from '../attachmentValidation.js';
import type { DesktopSessionState } from './session.js';
import type { createDesktopTurns } from './turns.js';

/** One temporary branch of the active desktop conversation. */
export function createSideChat(session: DesktopSessionState, turns: ReturnType<typeof createDesktopTurns>) {
  const drafts = new Map<string, { id: string; owner: number; parent: BaseAgent; agent: BaseAgent }>();
  let generation = 0;
  let runningId: string | undefined;
  let running: Promise<boolean> | undefined;

  async function send(owner: number, request: SideChatRequest, publish: (event: SideChatEvent) => void): Promise<void> {
    if (turns.processing || session.initializing) throw new Error('Wait for the current reply or workspace change to finish.');
    const parent = session.boot?.agent;
    const config = session.config;
    if (!parent || !config || request?.sessionName !== parent.sessionName || request.projectRoot !== config.projectRoot) {
      throw new Error('The active conversation changed. Open Side Chat again.');
    }
    if (!['build', 'cowork', 'design', 'diagram', 'datahub', 'finance'].includes(parent.agentMode)) {
      throw new Error('Side Chat is unavailable in this view.');
    }
    // Files must already be staged for the conversation this branches from; anything else is refused, never sent.
    const attachments = validateExistingAttachments(request?.attachments, parent.sessionName);
    if (typeof request.id !== 'string' || !request.id || request.id.length > 64 ||
        typeof request.text !== 'string' || (!request.text.trim() && !attachments?.length) || request.text.length > 20_000) {
      throw new Error('Enter a message up to 20,000 characters, or attach a file.');
    }

    const existing = drafts.get(request.id);
    const previous = existing?.parent === parent && existing.owner === owner ? existing.agent : undefined;
    const agent = parent.forkConversation(previous?.sessionName ?? `side-${randomUUID()}`, previous);
    let input: string | undefined;
    const financeBound = parent.agentMode === 'finance';
    if (financeBound) {
      const workspaceId = parent.sessionName.slice('finance-'.length);
      const workspace = loadFinanceWorkspace(workspaceId);
      bindFinanceWorkspace(agent.sessionName, workspace);
      input = `[Finance workspace ${workspace.name}; ID ${workspace.id}; revision ${workspace.revision}]\n${request.text.trim()}`;
    }

    // The first turn tells the agent what "the main chat" is; later turns already have it in their history.
    if (!previous) {
      // Only Code and Cowork agents have the session tools (graph builder), so only they are told about them.
      const tools = parent.agentMode === 'build' || parent.agentMode === 'cowork'
        ? ' To pass something to it, call send_session_message with session "main". It appears there as a note its user decides about. To hand it a task to do, call suggest_task. In a Side Chat its card offers "Send to main chat", and the main chat starts on it only when the user clicks.'
        : '';
      input = `[This is a Side Chat, a temporary branch of the conversation "${parent.sessionName}", which the user calls "the main chat".${tools} You cannot do anything else in it.]\n${input ?? request.text.trim()}`;
    }

    drafts.set(request.id, { id: request.id, owner, parent, agent });
    runningId = request.id;
    try {
      running = turns.sendSideMessage(request.text, {
        id: request.id,
        agent,
        input,
        publish: update => publish({ id: request.id, ...update }),
      }, attachments?.length ? attachments : undefined);
      await running;
    } finally {
      runningId = undefined;
      running = undefined;
      if (financeBound) clearFinanceWorkspace(agent.sessionName);
    }
  }

  function ownsDraft(owner: number, id: string): boolean {
    const draft = drafts.get(id);
    return draft?.owner === owner;
  }

  function clear() {
    if (drafts.size > 0) generation++;
    drafts.clear();
  }

  return {
    send,
    get generation() { return generation; },
    stop(owner: number, id: string) {
      if (ownsDraft(owner, id) && runningId === id) turns.interruptAgent(true);
    },
    discard(owner: number, id: string) {
      if (!turns.sideTurnActive && ownsDraft(owner, id)) drafts.delete(id);
    },
    clear,
    async detach(owner?: number) {
      if (owner !== undefined) {
        for (const [id, draft] of drafts.entries()) {
          if (draft.owner === owner) drafts.delete(id);
        }
      } else {
        drafts.clear();
      }
      if (running) {
        turns.interruptAgent(true);
        await running.catch(() => {});
      }
      generation++;
    },
  };
}

function loadFinanceWorkspace(id: string) {
  try {
    return getFinanceStore().load(id);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT' ||
        (error as Error).message === 'Invalid Finance workspace ID.') {
      throw new Error('Select a saved Finance workspace before asking Side Chat.');
    }
    throw error;
  }
}
