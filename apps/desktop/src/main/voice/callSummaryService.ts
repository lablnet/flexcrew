import {
  buildCallSummaryPrompt,
  formatCallDuration,
  formatCallSummaryMessage,
  formatCallTranscript,
  shouldSummarizeCall,
  type CallTranscriptEntry,
} from '@flexcrew/core/services/voice/callSummary.js';
import type { ExternalTurn, ExternalTurnResult } from '@flexcrew/core/agent/lifecycle/externalTurns.js';
import type { VoiceCallSummaryResult } from '../../shared/types/api.js';

/** How long the model may take to write the note before the summary is given up. */
export const CALL_SUMMARY_TIMEOUT_MS = 45_000;

export interface CallSummaryRequest {
  sessionName: string;
  entries: CallTranscriptEntry[];
  /** Call length in seconds, when the renderer knows it. */
  durationSeconds?: number;
}

export type CallSummaryResult = VoiceCallSummaryResult;

/** The agent the summary is asked of: only the chat it belongs to and a one-shot answer. */
export interface CallSummaryAgent {
  readonly sessionName: string;
  askSideQuestion(prompt: string): Promise<string>;
}

/** Host collaborators, injected so the service has no Electron/agent-host imports (and is testable). */
export interface CallSummaryDeps {
  /** Whether Settings → Voice → "Add a summary…" is on. */
  isEnabled: () => boolean;
  /** The agent of the chat that is open now, if any. */
  activeAgent: () => CallSummaryAgent | null | undefined;
  /** Writes into the active chat's history (queued while a turn runs; see `ExternalTurnWriter`). */
  appendExternalTurn: (turn: ExternalTurn) => ExternalTurnResult | null;
  timeoutMs?: number;
  log?: (message: string, error?: unknown) => void;
}

function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('The call summary took too long.')), ms);
  });
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
}

/**
 * Build the "call summary when you hang up" service. `summarize` never rejects: every failure comes
 * back as `{ added: false }` (and is logged) because the user has already left the call.
 *
 * The note is written only into the chat the call belonged to: the active session is checked before
 * asking the model and again before writing, and `ExternalTurnWriter` drops queued entries whose chat
 * changed meanwhile.
 */
export function createCallSummaryService(deps: CallSummaryDeps) {
  const timeoutMs = deps.timeoutMs ?? CALL_SUMMARY_TIMEOUT_MS;
  // Constant format string: the message is an argument, so `%` sequences in it are never interpreted.
  const log = deps.log ?? ((message, error) => console.warn('[voice] %s', message, error ?? ''));
  const agentFor = (sessionName: string) => {
    const agent = deps.activeAgent();
    return agent && agent.sessionName === sessionName ? agent : null;
  };

  async function summarize(request: CallSummaryRequest): Promise<CallSummaryResult> {
    if (!deps.isEnabled()) return { added: false, reason: 'disabled' };
    if (!shouldSummarizeCall(request.entries)) return { added: false, reason: 'too-short' };
    const agent = agentFor(request.sessionName);
    if (!agent) return { added: false, reason: 'session-changed' };

    try {
      const prompt = buildCallSummaryPrompt(formatCallTranscript(request.entries));
      const answer = await withTimeout(agent.askSideQuestion(prompt), timeoutMs);
      const content = formatCallSummaryMessage(answer, { durationLabel: formatCallDuration(request.durationSeconds) });
      if (!content) return { added: false, reason: 'empty' };
      // The user may have opened another chat while the model was writing.
      if (!agentFor(request.sessionName)) return { added: false, reason: 'session-changed' };
      const written = deps.appendExternalTurn({ role: 'assistant', text: content, source: 'voice-summary' });
      if (!written || written.status === 'rejected') {
        return { added: false, reason: 'failed', error: written ? `Not saved (${written.reason}).` : 'No open chat.' };
      }
      return { added: true };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      log('Call summary failed', error);
      return { added: false, reason: 'failed', error: message };
    }
  }

  return { summarize };
}

export type CallSummaryService = ReturnType<typeof createCallSummaryService>;
