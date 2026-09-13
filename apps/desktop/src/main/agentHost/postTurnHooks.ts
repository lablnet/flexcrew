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

/** The part of a chat's host these hooks read. */
export interface PostTurnHost {
  sessionName(): string | undefined;
  processing(): boolean;
  session: { boot?: { agent: PostTurnAgent } | null; config?: { remote?: unknown; agentMode?: string } | null };
}

type Message = { getType(): string; content: unknown };

export interface PostTurnAgent {
  workspace: { root: string };
  editSnapshots: { all(): Parameters<typeof buildTimeline>[1] };
  context: { state: { messages: Message[] } };
}

export interface PostTurnDeps<H extends PostTurnHost> {
  preferences(): { promptSuggestions: boolean; autoDesignCheck: boolean; suggestionModel: string };
  callActive(): boolean;
  /** A schedule's run is what the window shows: nothing is suggested or checked for it. */
  viewingScheduleRun(): boolean;
  isOpen(host: H): boolean;
  emit(channel: string, payload: unknown): void;
  /** Ask the chat's model one question without tools (`undefined` model: the chat's own). */
  ask(agent: PostTurnAgent, model: string, prompt: string): Promise<string>;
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
      const packages = listHandoffPackages(agent.workspace.root);
      const routes = packages[0] ? readRoutes(packages[0].dir) : {};
      const messages = agent.context.state.messages;
      const lastTurn = buildTimeline(messages as never, agent.editSnapshots.all(), { snapshotsDropped: false }).at(-1);
      const lastUser = messages.findLast(message => message.getType() === 'human');
      const decision = decideAutoDesignCheck({
        enabled: true,
        hasHandoffPackage: packages.length > 0,
        previewRunning: devServersOf(sessionName).some(server => server.running),
        routedScreens: Object.keys(routes).length,
        changedFiles: lastTurn?.files?.length ?? 0,
        lastUserText: typeof lastUser?.content === 'string' ? lastUser.content : '',
        attemptsSoFar: attempts.get(sessionName) ?? 0,
      });
      if (!decision || !deps.isOpen(host) || host.processing()) return;
      attempts.set(sessionName, decision.attempts);
      deps.emit('pr:event', { kind: 'fix', sessionName, text: decision.text });
    } catch {
      // A check is a convenience; failing to start one is not an error the user needs to see.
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
      if (messages.findLast(message => message.role === 'user')?.text.trim().startsWith('/')) return;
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
      void suggestNextPrompt(host);
      void autoDesignCheck(host);
    },
  };
}
