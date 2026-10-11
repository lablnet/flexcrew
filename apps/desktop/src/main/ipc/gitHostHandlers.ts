/** Pull request and issues of the open Code chat. Every call is the user's own click. */
import { type IpcMainInvokeEvent } from 'electron';
import { gitHostTokens } from '../git/gitHostTokensRuntime.js';
import { parseTokenKind } from '../git/gitHostTokens.js';
import {
  getCurrentState,
  pullRequests,
  issues,
} from '../agentHost.js';
import { assertOpenChat as assertChat } from './openChatGuard.js';

export function registerGitHostIpcHandlers(
  handle: (channel: string, handler: (event: IpcMainInvokeEvent, ...args: any[]) => any) => void
): void {
  const assertOpenChat = (value: unknown): void => assertChat(value, getCurrentState()?.sessionName);

  // Pull request of the open Code chat. Every call is the user's own click.
  // A caller that names its chat gets the status of that chat only, never of one opened meanwhile.
  handle('pr:status', (_e, chat?: unknown) => { assertOpenChat(chat); return pullRequests.status(); });
  handle('pr:suggest', () => pullRequests.suggest());
  handle('pr:draft', () => pullRequests.draft());
  handle('pr:create', (_e, input: unknown, chat?: unknown) => { assertOpenChat(chat); return pullRequests.create(input); });
  handle('pr:set-host-kind', (_e, host: unknown, kind: unknown) => pullRequests.setHostKind(host, kind));
  // A host without a command-line sign-in (Bitbucket Cloud) takes an access token the user pastes; it is never returned.
  handle('pr:token-save', (_e, kind: unknown, host: unknown, token: unknown) => { gitHostTokens.set(parseTokenKind(kind), host, token); return pullRequests.status(); });
  handle('pr:token-forget', (_e, kind: unknown, host: unknown) => { gitHostTokens.forget(parseTokenKind(kind), host); return pullRequests.status(); });
  handle('pr:merge-when-ready', (_e, chat?: unknown) => { assertOpenChat(chat); return pullRequests.mergeWhenReady(); });
  handle('pr:set-auto-fix', (_e, on: unknown, chat?: unknown) => { assertOpenChat(chat); return pullRequests.setAutoFix(on); });

  // Start from an issue (open Code chat). The issue text is only placed in the composer.
  handle('issues:availability', () => issues.availability());
  handle('issues:list', () => issues.list());
  handle('issues:start', async (_e, number: unknown) => ({ ...(await issues.start(number)), state: getCurrentState() }));
}
