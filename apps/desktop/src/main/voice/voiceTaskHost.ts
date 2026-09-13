/**
 * `run_flexcrew_task` with "in a new chat": the call stays in its own chat while the spoken task
 * runs in a new one in the background. The rules (may it start, what the model hears) are core's
 * `newSessionTask.ts`; this file only orders the steps through injected host operations. The turn
 * itself starts through `sendMessage`, so every approval still applies.
 */
import { newSessionRefusal, newSessionStarted } from '@flexcrew/core/services/voice/newSessionTask.js';

export type VoiceAgentTaskResult = { ok: true; result: string } | { ok: false; error: string };

export interface VoiceTaskHostDeps {
  /** The open chat, or null when none is ready. */
  current(): { name: string; mode: string; remote: boolean } | null;
  atCap(): boolean;
  newChatName(mode: string): string;
  /** Create a chat of this kind in the same project folder and make it the open chat. */
  createChat(mode: string, name: string): Promise<void>;
  /** Start the turn; resolves true once it is running (not when it ends). */
  startTurn(text: string): Promise<boolean>;
  /** Make a chat the open one again. */
  openChat(name: string): Promise<void>;
  /** Whether the open chat's turn is still running. */
  working(): boolean;
  /** Report a chat as finished in the background (for a turn that ended before the call's chat was reopened). */
  markFinished(name: string): void;
}

export function createVoiceTaskHost(deps: VoiceTaskHostDeps) {
  return {
    async startInNewChat(task: string): Promise<VoiceAgentTaskResult> {
      const open = deps.current();
      const refusal = newSessionRefusal({ mode: open?.mode, remote: !!open?.remote, atCap: deps.atCap() });
      if (refusal || !open) return { ok: false, error: refusal ?? 'FlexCrew is not ready yet.' };
      const name = deps.newChatName(open.mode);
      let endedAlready = false;
      try {
        await deps.createChat(open.mode, name);
        const started = await deps.startTurn(task);
        if (!started) return { ok: false, error: 'The new chat could not start the task right now.' };
        // A quick task can end before we leave: it would never be parked, so it is marked below.
        endedAlready = !deps.working();
        return { ok: true, result: newSessionStarted(name) };
      } catch (error) {
        return { ok: false, error: error instanceof Error ? error.message : String(error) };
      } finally {
        // The call belongs to the chat it started in; the new chat keeps working in the background.
        await deps.openChat(open.name).catch(() => undefined);
        if (endedAlready) deps.markFinished(name);
      }
    },
  };
}
