import { z } from 'zod';
import { CoreTool } from '../base.js';
import { getParentAgentContext } from '../../agent/parentContext.js';
import { untrustedPageContent } from '../../services/agent/untrustedContent.js';
import { SUGGESTED_TASK_CARD, encodeChatCard } from '../../services/cards/chatCards.js';
import { SESSION_TOOL_LIMITS, SIDE_CHAT_PARENT_ALIASES, clipMessage, getSessionDirectory } from '../../services/sessions/sessionDirectory.js';
import { normalizeSuggestedTask } from '../../services/sessions/suggestedTask.js';
import { NESTED_SESSION_CARD } from '../../services/cards/chatCards.js';
import {
  getNestedSessionStarter, nestedSessionApprovalText, nestedSessionStarted, normalizeNestedSessionRequest,
  type NestedSessionCardData,
} from '../../services/sessions/nestedSession.js';
import { requestApproval } from '../../services/agent/approval.js';
import { withoutAgentScope } from '../../agent/scope.js';
import { withoutParentAgentContext } from '../../agent/parentContext.js';
import { owningSessionName } from '../../utils/sessionNames.js';
import {
  LIST_SESSIONS_DESCRIPTION, READ_SESSION_DESCRIPTION, SEND_SESSION_MESSAGE_DESCRIPTION, START_SESSION_DESCRIPTION, SUGGEST_TASK_DESCRIPTION,
} from '../../prompts/tools/sessions/sessionTools.js';

export const SESSION_TOOL_NAMES = ['list_sessions', 'read_session', 'send_session_message', 'suggest_task', 'start_session'] as const;

const UNAVAILABLE = '[INFO] Other chats are only reachable in the FlexCrew desktop app.';

/** The chat the calling agent belongs to, or an error text when the caller is a helper agent. */
function caller(tool: string): { session: string } | { error: string } {
  const agent = getParentAgentContext()?.agent;
  if (agent?.config.isSubagent) return { error: `[ERROR] ${tool} is available in primary Code and Cowork sessions only.` };
  return { session: agent ? owningSessionName(agent) : 'default' };
}

const nameSchema = z.string().min(1).max(255).describe('Chat name from list_sessions');

export class ListSessionsTool extends CoreTool<z.ZodObject<Record<string, never>>> {
  name = 'list_sessions';
  description = LIST_SESSIONS_DESCRIPTION;
  schema = z.object({});

  async _call(): Promise<string> {
    const from = caller(this.name);
    if ('error' in from) return from.error;
    const directory = getSessionDirectory();
    if (!directory) return UNAVAILABLE;
    const sessions = (await directory.list(from.session)).slice(0, SESSION_TOOL_LIMITS.sessions);
    if (sessions.length === 0) return 'There are no other recent chats of this kind.';
    // Titles are written by users and models: data, like the rest.
    return untrustedPageContent(
      `${sessions.length} other chat${sessions.length === 1 ? '' : 's'}, most recent first.`,
      sessions.map(session => `${session.name} | ${clipMessage(session.title, 120)} | last used ${session.updatedAt} | ${session.messageCount} messages${session.working ? ' | working now' : ''}${session.underYou ? ' | under this chat' : ''}`).join('\n')
    );
  }
}

const readSchema = z.object({ session: nameSchema, messages: z.number().int().min(1).max(SESSION_TOOL_LIMITS.messages).optional().describe(`How many recent messages (default 10, max ${SESSION_TOOL_LIMITS.messages})`) });

export class ReadSessionTool extends CoreTool<typeof readSchema> {
  name = 'read_session';
  description = READ_SESSION_DESCRIPTION;
  schema = readSchema;

  async _call(input: z.infer<typeof readSchema>): Promise<string> {
    const from = caller(this.name);
    if ('error' in from) return from.error;
    const directory = getSessionDirectory();
    if (!directory) return UNAVAILABLE;
    const messages = await directory.read(from.session, input.session, input.messages ?? 10);
    // A chat that is out of scope is reported exactly like one that does not exist.
    if (!messages) return '[ERROR] That chat is not in list_sessions.';
    if (messages.length === 0) return 'That chat has no messages yet.';
    return untrustedPageContent(
      `The last ${messages.length} message${messages.length === 1 ? '' : 's'} of chat ${input.session}.`,
      messages.map(message => `${message.role === 'user' ? 'User' : 'Assistant'}: ${clipMessage(message.text)}`).join('\n\n')
    );
  }
}

const sendSchema = z.object({ session: nameSchema, message: z.string().min(1).max(SESSION_TOOL_LIMITS.sendChars).describe('What to tell that chat') });

export class SendSessionMessageTool extends CoreTool<typeof sendSchema> {
  name = 'send_session_message';
  description = SEND_SESSION_MESSAGE_DESCRIPTION;
  schema = sendSchema;

  async _call(input: z.infer<typeof sendSchema>): Promise<string> {
    const from = caller(this.name);
    if ('error' in from) return from.error;
    const directory = getSessionDirectory();
    if (!directory) return UNAVAILABLE;
    // A side chat's own parent is not in list_sessions (it is the caller's chat): "main" or its name reaches it as a note.
    const parent = getParentAgentContext()?.agent?.conversationBranch?.parentSessionName;
    const toParent = !!parent && (input.session === parent || SIDE_CHAT_PARENT_ALIASES.test(input.session.trim()));
    const result = toParent ? await directory.sendFromSideChat(parent, input.message) : await directory.send(from.session, input.session, input.message);
    return result.status === 'delivered'
      ? '[OK] The message was left for that chat. Its user will see it as a card and decides what to do with it; do not wait for a reply.'
      : `[NOT SENT] ${result.reason}`;
  }
}

const suggestSchema = z.object({
  title: z.string().min(1).max(200).describe('Short name of the task'),
  prompt: z.string().min(1).max(8000).describe('Complete instructions for the task, understandable without this conversation'),
  worktree: z.boolean().optional().describe('Suggest starting it in its own Git worktree (Code chats)'),
});

export class SuggestTaskTool extends CoreTool<typeof suggestSchema> {
  name = 'suggest_task';
  description = SUGGEST_TASK_DESCRIPTION;
  schema = suggestSchema;

  async _call(input: z.infer<typeof suggestSchema>): Promise<string> {
    const from = caller(this.name);
    if ('error' in from) return from.error;
    const task = normalizeSuggestedTask(input);
    if (!task) return '[ERROR] A suggested task needs a title and a prompt.';
    return `Suggested to the user: "${task.title}". They choose whether to start it in a new chat or here; carry on with your current work.\n\n${encodeChatCard(SUGGESTED_TASK_CARD, task)}`;
  }
}

const startSchema = z.object({
  title: z.string().min(1).max(200).describe('Short name of the task; it becomes the nested chat\'s title'),
  prompt: z.string().min(1).max(8000).describe('Complete instructions, understandable without this conversation: the goal, the files or area, and what done looks like'),
  worktree: z.boolean().optional().describe('Give the nested chat its own Git worktree (Code chats in a Git repository), so its edits do not touch this chat\'s files'),
  context: z.enum(['fresh', 'conversation']).optional().describe('"fresh" (default): the nested chat knows only your prompt. "conversation": it also starts with a copy of this conversation, for a task that leans on what was said and found here; the prompt still has to say what to do.'),
});

export class StartSessionTool extends CoreTool<typeof startSchema> {
  name = 'start_session';
  description = START_SESSION_DESCRIPTION;
  schema = startSchema;

  async _call(input: z.infer<typeof startSchema>): Promise<string> {
    const from = caller(this.name);
    if ('error' in from) return from.error;
    // A side chat is a temporary branch of a conversation, not a chat that can have chats under it.
    if (getParentAgentContext()?.agent?.conversationBranch) return '[ERROR] start_session is not available in Side Chat. Use suggest_task instead.';
    const starter = getNestedSessionStarter();
    if (!starter) return '[INFO] Nested chats are only available in the FlexCrew desktop app. Use suggest_task, or do the task here.';
    const request = normalizeNestedSessionRequest(input);
    if (!request) return '[ERROR] A nested chat needs a title and a prompt, and the prompt cannot be a slash command.';
    // Checked before asking, so the user is never asked about something that cannot happen.
    const refusal = starter.refusal(from.session);
    if (refusal) return `[NOT STARTED] ${refusal}`;
    const [approved, reason] = await requestApproval('start_session', nestedSessionApprovalText(request));
    if (!approved) return `[DENIED BY USER] The nested chat was not started${reason ? ` (${reason})` : ''}.`;
    // The new chat's first turn belongs to that chat: nothing it awaits may run inside this chat's scope.
    const result = await withoutAgentScope(() => withoutParentAgentContext(() => starter.start(from.session, request)));
    if (result.status === 'refused') return `[NOT STARTED] ${result.reason}`;
    const card: NestedSessionCardData = { sessionName: result.sessionName, title: result.title };
    return `${nestedSessionStarted(result)}\n\n${encodeChatCard(NESTED_SESSION_CARD, card)}`;
  }
}
