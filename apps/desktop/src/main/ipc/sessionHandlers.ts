import { type IpcMainInvokeEvent } from 'electron';
import {
  initAgent,
  listSessions,
  renameSession,
  switchSession,
  createSession,
  sendMessage,
  interruptAgent,
  resolveApproval,
  resolveQA,
  cancelQA,
  getCurrentState,
  listSlashCommands,
  listSkills,
  setAgentMode,
  setPermissionMode,
  sideChat,
} from '../agentHost.js';
import type { StagedAttachmentInput } from '@flexcrew/core/types/attachment.js';
import type { AgentMode, PermissionMode } from '@flexcrew/core/types/agent.js';
import type { SideChatRequest } from '../../shared/types/sideChat.js';

export function registerSessionIpcHandlers(
  handle: (channel: string, handler: (event: IpcMainInvokeEvent, ...args: any[]) => any) => void
): void {
  const watchedSideChatOwners = new WeakSet<IpcMainInvokeEvent['sender']>();

  handle('side-chat:send', (event, request: SideChatRequest) =>
    sideChat.send(event.sender.id, request, update => {
      if (!event.sender.isDestroyed()) event.sender.send('side-chat:update', update);
    })
  );

  handle('side-chat:stop', (event, id: string) => sideChat.stop(event.sender.id, id));
  handle('side-chat:discard', (event, id: string) => sideChat.discard(event.sender.id, id));

  handle('agent:init', async (event, projectRoot?: string) => {
    const { sender } = event;
    if (!watchedSideChatOwners.has(sender)) {
      const owner = sender.id;
      watchedSideChatOwners.add(sender);
      sender.once('destroyed', () => void sideChat.detach(owner));
    }
    await sideChat.detach();
    return initAgent(projectRoot);
  });

  handle('agent:list-sessions', () => listSessions());

  handle('agent:rename-session', (_e, name: unknown, title: unknown) => {
    // Validate at the IPC boundary; the store bounds and normalises the title itself.
    if (typeof name !== 'string' || !name || (title !== null && typeof title !== 'string')) {
      throw new Error('Invalid rename request.');
    }
    return renameSession(name, title as string | null);
  });

  handle('agent:switch-session', async (_e, name: string) => {
    return switchSession(name);
  });

  handle('agent:new-session', async (_e, mode?: AgentMode) => {
    return createSession(mode);
  });

  handle(
    'agent:send-message',
    async (
      _e,
      text: string,
      attachmentInputs?: StagedAttachmentInput[],
      existingAttachments?: import('@flexcrew/core/types/attachment.js').MessageAttachment[]
    ) => {
      await sendMessage(text, attachmentInputs, existingAttachments);
      return getCurrentState();
    }
  );

  handle('agent:interrupt', () => {
    interruptAgent();
    return getCurrentState();
  });

  handle('agent:approve', (_e, id: string, choice: 'once' | 'always' | 'deny') => {
    resolveApproval(id, choice);
  });

  handle('agent:qa-submit', (_e, id: string, answers: Record<string, string>) => {
    resolveQA(id, answers);
  });

  handle('agent:qa-cancel', (_e, id: string) => {
    cancelQA(id);
  });

  handle('agent:get-state', () => getCurrentState());

  handle('agent:list-commands', () => listSlashCommands());

  handle('agent:list-skills', () => listSkills());

  handle('agent:set-mode', async (_e, mode: AgentMode) => {
    return setAgentMode(mode);
  });

  handle('agent:set-permission-mode', async (_e, mode: PermissionMode) => {
    return setPermissionMode(mode);
  });
}
