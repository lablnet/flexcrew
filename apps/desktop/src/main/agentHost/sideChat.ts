import { randomUUID } from 'node:crypto';
import type { BaseAgent } from '@flexcrew/core/agent/BaseAgent.js';
import { bindFinanceWorkspace, clearFinanceWorkspace } from '@flexcrew/core/services/finance/context.js';
import { getFinanceStore } from '@flexcrew/core/services/finance/store.js';
import type { SideChatEvent, SideChatRequest } from '../../shared/types/sideChat.js';
import type { DesktopSessionState } from './session.js';
import type { createDesktopTurns } from './turns.js';

/** One temporary branch of the active desktop conversation. */
export function createSideChat(session: DesktopSessionState, turns: ReturnType<typeof createDesktopTurns>) {
  let draft: { id: string; owner: number; parent: BaseAgent; agent: BaseAgent } | undefined;
  let generation = 0;
  let running: Promise<boolean> | undefined;

  async function send(owner: number, request: SideChatRequest, publish: (event: SideChatEvent) => void): Promise<void> {
    if (turns.processing || session.initializing) throw new Error('Wait for the current reply or workspace change to finish.');
    const parent = session.boot?.agent;
    const config = session.config;
    if (!parent || !config || request?.sessionName !== parent.sessionName || request.projectRoot !== config.projectRoot) {
      throw new Error('The active conversation changed. Open Side Chat again.');
    }
    if (!['build', 'cowork', 'design', 'datahub', 'finance'].includes(parent.agentMode)) {
      throw new Error('Side Chat is unavailable in this view.');
    }
    if (typeof request.id !== 'string' || !request.id || request.id.length > 64 ||
        typeof request.text !== 'string' || !request.text.trim() || request.text.length > 20_000) {
      throw new Error('Enter a message up to 20,000 characters.');
    }

    const previous = draft?.parent === parent && draft.id === request.id && draft.owner === owner ? draft.agent : undefined;
    const agent = parent.forkConversation(previous?.sessionName ?? `side-${randomUUID()}`, previous);
    let input: string | undefined;
    if (parent.agentMode === 'finance') {
      const workspaceId = parent.sessionName.slice('finance-'.length);
      const workspace = loadFinanceWorkspace(workspaceId);
      bindFinanceWorkspace(agent.sessionName, workspace);
      input = `[Finance workspace ${workspace.name}; ID ${workspace.id}; revision ${workspace.revision}]\n${request.text.trim()}`;
    }

    draft = { id: request.id, owner, parent, agent };
    try {
      running = turns.sendSideMessage(request.text, {
        agent,
        input,
        publish: update => publish({ id: request.id, ...update }),
      });
      await running;
    } finally {
      running = undefined;
      if (input) clearFinanceWorkspace(agent.sessionName);
    }
  }

  function ownsDraft(owner: number, id: string): boolean {
    return draft?.owner === owner && draft.id === id;
  }

  function clear() {
    if (draft) generation++;
    draft = undefined;
  }

  return {
    send,
    get generation() { return generation; },
    stop(owner: number, id: string) {
      if (ownsDraft(owner, id)) turns.interruptAgent(true);
    },
    discard(owner: number, id: string) {
      if (!turns.sideTurnActive && ownsDraft(owner, id)) draft = undefined;
    },
    clear,
    async detach(owner?: number) {
      if (!draft || (owner !== undefined && draft.owner !== owner)) return;
      const current = draft;
      if (running) {
        turns.interruptAgent(true);
        await running.catch(() => {});
      }
      if (draft === current) clear();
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
