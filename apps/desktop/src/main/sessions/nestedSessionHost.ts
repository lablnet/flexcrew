/**
 * Desktop side of nested chats (`start_session`). The rules (who may start one, what the starting
 * chat is told) are core's `services/sessions/nestedSession.ts`; this orders the steps through
 * injected host operations, so it is tested without Electron: create the chat in the same project,
 * link it under the chat that started it, start its first turn through the normal send path (every
 * approval and limit still applies), and bring the starting chat back. When the nested chat's first
 * turn ends, its last reply is left in the starting chat as a note for the user.
 */
import {
  nestedSessionRefusal, nestedSessionReport, normalizeNestedSessionRequest,
  type NestedSessionRequest, type NestedSessionResult, type NestedSessionStarter,
} from '@flexcrew/core/services/sessions/nestedSession.js';
import type { NestedCardStart } from '../../shared/nestedSession.js';

export interface NestedSessionHostDeps {
  /** The chat open in the main window, or null when none is ready (or a scheduled run is shown). */
  open(): { name: string; mode: string; remote: boolean } | null;
  /** Whether this chat was itself started as a nested chat. */
  isNested(name: string): boolean;
  atCap(): boolean;
  newChatName(mode: string): string;
  /** Create a chat of this kind in the same project and make it the open chat (the working one keeps running). */
  createChat(mode: string, name: string): Promise<void>;
  /** Whether the open chat's folder can have a worktree. */
  canUseWorktree(): boolean;
  /** Give the open chat its own worktree. */
  enableWorktree(): Promise<void>;
  /** Give the open chat (the new one) a copy of `from`'s conversation, before its first turn. */
  copyConversation(from: string): Promise<void>;
  /** Start the turn in the open chat; resolves true once it is running (not when it ends). */
  startTurn(text: string): Promise<boolean>;
  /** Make a chat the open one again. */
  openChat(name: string): Promise<void>;
  /** Whether the open chat's turn is still running. */
  working(): boolean;
  /** Report a chat as finished in the background (for a turn that ended before the starting chat was reopened). */
  markFinished(name: string): void;
  /** Remember that `child` was started by `parent`, for the chat list and the one-level rule. */
  recordNested(parent: string, child: string): void;
  /** Drop what is remembered about a chat that never ran (it was never saved, so nothing else knows it). */
  forgetChat(name: string): void;
  setTitle(name: string, title: string): Promise<void>;
  /** The text of a chat's last assistant message, or null. */
  lastReply(name: string): Promise<string | null>;
  /** Leave a note in `parent`'s inbox (the usual limits and block list apply). */
  leaveNote(parent: string, note: { fromSession: string; fromTitle: string; text: string }): void;
}

export function createNestedSessionHost(deps: NestedSessionHostDeps) {
  /** Nested chats whose first turn has not ended yet, with the chat to tell. In memory: a turn does not survive a restart. */
  const awaited = new Map<string, { parent: string; title: string }>();
  // Starting one moves the main window to the new chat and back; two at once would leave the wrong chat open.
  let queue: Promise<unknown> = Promise.resolve();

  function refusal(fromSession: string): string | null {
    return nestedSessionRefusal({ open: deps.open() ?? undefined, fromSession, fromNested: deps.isNested(fromSession), atCap: deps.atCap() });
  }

  /** The chat never ran: no report is expected from it and its link is not kept. */
  function abandon(name: string): void {
    awaited.delete(name);
    try { deps.forgetChat(name); } catch { /* a leftover link to a chat that does not exist shows nothing */ }
  }

  async function start(fromSession: string, request: NestedSessionRequest): Promise<NestedSessionResult> {
    // Asked again: the user may have taken a while to answer, or an earlier start took the last slot.
    const reason = refusal(fromSession);
    const open = deps.open();
    if (reason || !open) return { status: 'refused', reason: reason ?? 'FlexCrew is not ready yet.' };
    const name = deps.newChatName(open.mode);
    let created = false;
    let started = false;
    let endedAlready = false;
    try {
      await deps.createChat(open.mode, name);
      created = true;
      // Linked before the turn starts, so the chat is never listed on its own and can never start nested chats itself.
      deps.recordNested(fromSession, name);
      // Without Git there is no worktree to give: the chat works in the same folder and the agent is told so.
      const worktree = request.worktree && open.mode === 'build' && deps.canUseWorktree();
      if (worktree) await deps.enableWorktree();
      // Asked for by the starting agent only: the new chat begins knowing what was said there.
      if (request.inheritConversation) await deps.copyConversation(fromSession);
      awaited.set(name, { parent: fromSession, title: request.title });
      if (!(await deps.startTurn(request.prompt))) {
        abandon(name);
        return { status: 'refused', reason: 'The task could not be started in a new chat right now. Do it here, or try again.' };
      }
      started = true;
      // A quick task can end before we leave: it would never be parked, so it is marked below.
      endedAlready = !deps.working();
      await deps.setTitle(name, request.title).catch(() => undefined);
      return { status: 'started', sessionName: name, title: request.title, worktree };
    } catch (error) {
      // A failure after the turn began (naming the chat) leaves a working chat: only one that never ran is dropped.
      if (!started) abandon(name);
      return { status: 'refused', reason: error instanceof Error ? error.message : String(error) };
    } finally {
      // The starting chat is still working: it must be the open chat again whatever happened.
      if (created) await deps.openChat(fromSession).catch(() => undefined);
      if (endedAlready) deps.markFinished(name);
    }
  }

  const starter: NestedSessionStarter = {
    refusal,
    start(fromSession, request) {
      const run = queue.then(() => start(fromSession, request));
      queue = run.catch(() => undefined);
      return run;
    },
  };

  return {
    starter,
    /**
     * The user clicked "Start in a new chat" on a suggested task of the open chat. The click is the
     * decision, so nothing is asked again; the same rules and the same start as `start_session` apply.
     * `input` comes from the renderer (card data is message text) and is validated here.
     */
    async startFromCard(input: unknown): Promise<NestedCardStart> {
      const request = normalizeNestedSessionRequest(input);
      if (!request) return { status: 'failed', reason: 'This task has no title or prompt, or its prompt is a command.' };
      const open = deps.open();
      if (!open || refusal(open.name)) return { status: 'unavailable' };
      const result = await starter.start(open.name, request);
      return result.status === 'started' ? { status: 'started', sessionName: result.sessionName, title: result.title } : { status: 'failed', reason: result.reason };
    },
    /** A chat's turn ended. For a nested chat's first turn, its last reply goes to the chat that started it. Never throws. */
    async turnEnded(name: string): Promise<void> {
      const waiting = awaited.get(name);
      if (!waiting) return;
      awaited.delete(name);
      try {
        const reply = await deps.lastReply(name).catch(() => null);
        deps.leaveNote(waiting.parent, { fromSession: name, fromTitle: waiting.title, text: nestedSessionReport(waiting.title, reply) });
      } catch {
        // The note is a convenience: the nested chat itself still shows what happened.
      }
    },
    /** A chat was deleted: nothing is reported from it or to it any more. */
    forget(name: string): void {
      awaited.delete(name);
      for (const [child, waiting] of awaited) if (waiting.parent === name) awaited.delete(child);
    },
  };
}

export type NestedSessionHost = ReturnType<typeof createNestedSessionHost>;
