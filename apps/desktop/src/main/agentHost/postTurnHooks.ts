/**
 * What happens in the open chat after one of its turns ends, when the user has asked for it: the
 * ghost-text suggestion for the next message, and the automatic design check. Both are best effort
 * (a failure is never shown) and both only act on the chat that is still open, idle and unchanged.
 * The host's pieces are injected, so this is tested without Electron.
 */
import { decideAutoDesignCheck } from '@flexcrew/core/services/design/autoCheck.js';
import { listHandoffPackages, readRoutes } from '@flexcrew/core/services/design/designRoutes.js';
import { devServersOf } from '@flexcrew/core/services/preview/runtime.js';
import { cleanSuggestion, suggestionPrompt } from '@flexcrew/core/services/suggestions/promptSuggestion.js';
import { buildTimeline } from '@flexcrew/core/services/timeline/timeline.js';
import { isAutomaticMessage } from '@flexcrew/core/services/agent/automaticMessages.js';
import { decideFinishCheck } from '@flexcrew/core/services/agent/finishCheck.js';
import { extractTextContent } from '@flexcrew/core/utils/messageContent.js';

/**
 * The event that asks the window to send a message FlexCrew wrote itself (a finish check, a design
 * check) through the chat's normal queue, like a typed one. `{ sessionName, text }`.
 */
export const AUTO_MESSAGE_CHANNEL = 'agent:auto-message';

/** The part of a chat's host these hooks read. */
export interface PostTurnHost {
  sessionName(): string | undefined;
  processing(): boolean;
  session: { boot?: { agent: PostTurnAgent } | null; config?: { remote?: unknown; agentMode?: string; permissionMode?: string } | null };
}

type Message = { getType(): string; content: unknown; tool_calls?: Array<{ name: string }>; additional_kwargs?: Record<string, unknown> };

export interface PostTurnAgent {
  workspace: { root: string };
  editSnapshots: { all(): Parameters<typeof buildTimeline>[1] };
  context: { state: { messages: Message[] } };
  /** The chat's own task list, when it has a scope. */
  scope?: { todos: ReadonlyArray<{ content: string; status: 'pending' | 'in_progress' | 'completed' | 'cancelled' }> } | null;
}

export interface PostTurnDeps<H extends PostTurnHost> {
  preferences(): { promptSuggestions: boolean; autoDesignCheck: boolean; suggestionModel: string; finishCheck: boolean };
  callActive(): boolean;
  /** A schedule's run is what the window shows: nothing is suggested or checked for it. */
  viewingScheduleRun(): boolean;
  isOpen(host: H): boolean;
  emit(channel: string, payload: unknown): void;
  /** Ask the chat's model one question without tools (`undefined` model: the chat's own). */
  ask(agent: PostTurnAgent, model: string, prompt: string): Promise<string>;
  /** What the design check needs to know about the project; the default reads the disk and the running previews. */
  designState?(agent: PostTurnAgent, sessionName: string): DesignCheckState;
}

/** Whether a project is set up for the automatic design check. */
export interface DesignCheckState {
  hasHandoffPackage: boolean;
  previewRunning: boolean;
  /** Screens whose page is remembered. */
  routedScreens: number;
}

function readDesignState(agent: PostTurnAgent, sessionName: string): DesignCheckState {
  const packages = listHandoffPackages(agent.workspace.root);
  const routes = packages[0] ? readRoutes(packages[0].dir) : {};
  return {
    hasHandoffPackage: packages.length > 0,
    previewRunning: devServersOf(sessionName).some(server => server.running),
    routedScreens: Object.keys(routes).length,
  };
}

export function createPostTurnHooks<H extends PostTurnHost>(deps: PostTurnDeps<H>) {
  /** Automatic design checks sent since the user last wrote in each chat. */
  const attempts = new Map<string, number>();

  /**
   * After a turn that changed files, when the user turned it on: ask the open chat to check the build against the
   * design (core `services/design/autoCheck.ts`). The message goes through the renderer's normal queue, like a typed one.
   */
  async function autoDesignCheck(host: H): Promise<void> {
    try {
      const agent = host.session.boot?.agent;
      const sessionName = host.sessionName();
      const config = host.session.config;
      if (!agent || !sessionName || !config || config.remote || (config.agentMode ?? 'build') !== 'build') return;
      if (!deps.preferences().autoDesignCheck || deps.viewingScheduleRun()) return;
      const design = (deps.designState ?? readDesignState)(agent, sessionName);
      const messages = agent.context.state.messages;
      const lastTurn = buildTimeline(messages as never, agent.editSnapshots.all(), { snapshotsDropped: false }).at(-1);
      const lastUser = messages.findLast(message => message.getType() === 'human');
      const decision = decideAutoDesignCheck({
        enabled: true,
        ...design,
        changedFiles: lastTurn?.files?.length ?? 0,
        lastUserText: typeof lastUser?.content === 'string' ? lastUser.content : '',
        attemptsSoFar: attempts.get(sessionName) ?? 0,
      });
      // This runs when the turn reports it is complete, which is before it has finished unwinding, so
      // the chat still counts as working here. The message goes through the window's queue, which
      // sends it once the chat is free; asking for an idle chat at this point would never be true.
      if (!decision || !deps.isOpen(host)) return;
      attempts.set(sessionName, decision.attempts);
      deps.emit(AUTO_MESSAGE_CHANNEL, { sessionName, text: decision.text });
    } catch {
      // A check is a convenience; failing to start one is not an error the user needs to see.
    }
  }

  /**
   * After a Code turn that left its task list unfinished or changed files without checking them:
   * send the open chat one ordinary message that holds the agent to it (core
   * `services/agent/finishCheck.ts`). Returns whether a check was sent, so nothing else is added on top.
   */
  function finishCheck(host: H): boolean {
    try {
      const agent = host.session.boot?.agent;
      const sessionName = host.sessionName();
      const config = host.session.config;
      if (!agent || !sessionName || !config || deps.viewingScheduleRun() || deps.callActive() || !deps.isOpen(host)) return false;
      const messages = agent.context.state.messages;
      // The message that started the turn: one the user added while it ran is part of the turn, not its start.
      const turnStart = messages.findLastIndex(message => message.getType() === 'human' && message.additional_kwargs?.steered !== true);
      if (turnStart < 0) return false;
      const turn = messages.slice(turnStart + 1);
      const text = decideFinishCheck({
        enabled: deps.preferences().finishCheck,
        isCodeChat: (config.agentMode ?? 'build') === 'build',
        todos: agent.scope?.todos ?? [],
        toolCalls: turn.flatMap(message => (message.getType() === 'ai' ? (message.tool_calls ?? []).map(call => call.name) : [])),
        turnMessage: extractTextContent(messages[turnStart].content as never),
        finalReply: extractTextContent((turn.findLast(message => message.getType() === 'ai')?.content ?? '') as never),
        planMode: config.permissionMode === 'plan',
      });
      if (!text) return false;
      // Through the window's queue, like a typed message: it waits for the turn to finish unwinding.
      deps.emit(AUTO_MESSAGE_CHANNEL, { sessionName, text });
      return true;
    } catch {
      // A check is a convenience; failing to start one is not an error the user needs to see.
      return false;
    }
  }

  /**
   * After an answer, ask the chat's model what the user is likely to send next and offer it as ghost text. Skipped when
   * turned off, during a voice call, after a slash command, and whenever the chat has moved on by the time the answer arrives.
   */
  async function suggestNextPrompt(host: H): Promise<void> {
    const agent = host.session.boot?.agent;
    const sessionName = host.sessionName();
    if (!agent || !sessionName) return;
    try {
      if (!deps.preferences().promptSuggestions || deps.callActive()) return;
      const messages = agent.context.state.messages
        .filter(message => message.getType() === 'human' || message.getType() === 'ai')
        .map(message => ({ role: message.getType() === 'human' ? 'user' as const : 'assistant' as const, text: typeof message.content === 'string' ? message.content : '' }));
      const lastUser = messages.findLast(message => message.role === 'user')?.text.trim() ?? '';
      if (lastUser.startsWith('/') || isAutomaticMessage(lastUser)) return;
      const prompt = suggestionPrompt(messages);
      if (!prompt) return;
      const count = agent.context.state.messages.length;
      const text = cleanSuggestion(await deps.ask(agent, deps.preferences().suggestionModel, prompt));
      // Only for the chat that is still open, idle and where nothing new was said meanwhile.
      if (!text || !deps.isOpen(host) || host.processing() || host.sessionName() !== sessionName || agent.context.state.messages.length !== count) return;
      deps.emit('agent:prompt-suggestion', { sessionName, text });
    } catch {
      // A suggestion is a convenience; failing to get one is not an error the user needs to see.
    }
  }

  return {
    /** The chat was deleted: its count of automatic checks goes too. */
    forget(sessionName: string): void { attempts.delete(sessionName); },
    /** Called when the open chat's turn is complete. */
    onTurnComplete(host: H): void {
      // A finish check starts another turn right away: a suggestion or a design check now would be for the wrong moment.
      if (finishCheck(host)) return;
      void suggestNextPrompt(host);
      void autoDesignCheck(host);
    },
  };
}
