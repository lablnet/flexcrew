import type { ApprovalType } from '@flexcrew/core/types/core.js';
import type { Question } from '@flexcrew/core/types/qa.js';

/**
 * Where a prompt came from. `sideChat` marks one raised by a Side Chat turn (and `sideChatId` its
 * tab), so the app shows it in that panel, not in the chat.
 */
export interface PromptOrigin {
  sideChat?: true;
  sideChatId?: string;
}

/** An approval or question a chat is waiting on. */
export type PendingInteraction =
  | ({ kind: 'approval'; id: string; type: string; details: string } & PromptOrigin)
  | ({ kind: 'question'; id: string; questions: Question[] } & PromptOrigin);

/** How an approval ends: allowed or not, the reason for the agent, and whether it was "always". */
export type ApprovalOutcome = [approved: boolean, message: string, always: boolean];

/** An approval taken off the waiting list: the caller decides the outcome and settles it. */
export interface WaitingApproval {
  type: ApprovalType;
  details: string;
  settle: (outcome: ApprovalOutcome) => void;
}

export interface PendingPromptsDeps {
  /** Tell the chat's window that a prompt waits (`agent:approval-needed`, `agent:qa-needed`). */
  emit: (channel: 'agent:approval-needed' | 'agent:qa-needed', payload: unknown) => void;
  newId: () => string;
  /** Where a prompt raised right now comes from (the Side Chat turn that is running, or the chat). */
  origin: () => PromptOrigin;
}

/** Only the origin fields of a stored prompt, for the events and lists that show it again. */
function originOf(pending: PromptOrigin): PromptOrigin {
  if (!pending.sideChat) return {};
  return pending.sideChatId ? { sideChat: true, sideChatId: pending.sideChatId } : { sideChat: true };
}

/**
 * The approvals and questions one chat is waiting on. A prompt waits here until the user answers
 * it, the turn is stopped (`cancelAll`), or the chat goes away; a chat that is opened again is
 * shown its prompts with `replay`. Deciding what an answer means (rules, "Always allow") stays
 * with the caller: this only holds the prompts and hands each one out once.
 */
export function createPendingPrompts({ emit, newId, origin }: PendingPromptsDeps) {
  const approvals = new Map<string, WaitingApproval & PromptOrigin>();
  const questions = new Map<string, { questions: Question[]; settle: (answers: Record<string, string>) => void } & PromptOrigin>();
  let listener: ((waiting: boolean) => void) | undefined;

  const notify = (): void => listener?.(approvals.size > 0 || questions.size > 0);

  function list(): PendingInteraction[] {
    return [
      ...[...approvals].map(([id, pending]) => ({ kind: 'approval' as const, id, type: pending.type, details: pending.details, ...originOf(pending) })),
      ...[...questions].map(([id, pending]) => ({ kind: 'question' as const, id, questions: pending.questions, ...originOf(pending) })),
    ];
  }

  return {
    /** Ask for an approval and wait for its outcome. */
    askApproval(type: ApprovalType, details: string): Promise<ApprovalOutcome> {
      const id = newId();
      return new Promise<ApprovalOutcome>((settle) => {
        const from = origin();
        approvals.set(id, { type, details, settle, ...from });
        notify();
        emit('agent:approval-needed', { id, type, details, ...from });
      });
    },

    /** Ask the user questions and wait for the answers (empty when cancelled). */
    askQuestions(asked: Question[]): Promise<Record<string, string>> {
      const id = newId();
      return new Promise<Record<string, string>>((settle) => {
        const from = origin();
        questions.set(id, { questions: asked, settle, ...from });
        notify();
        emit('agent:qa-needed', { id, questions: asked, ...from });
      });
    },

    /** Take a waiting approval to decide it; undefined for an unknown or already answered id. */
    takeApproval(id: string): WaitingApproval | undefined {
      const pending = approvals.get(id);
      if (!pending) return undefined;
      approvals.delete(id);
      notify();
      return { type: pending.type, details: pending.details, settle: pending.settle };
    },

    /** Answer waiting questions; an unknown or already answered id does nothing. */
    answerQuestions(id: string, answers: Record<string, string>): void {
      const pending = questions.get(id);
      if (!pending) return;
      questions.delete(id);
      notify();
      pending.settle(answers);
    },

    /** The turn stopped: every approval is denied as interrupted and every question gets no answers. */
    cancelAll(): void {
      for (const pending of approvals.values()) pending.settle([false, 'interrupted', false]);
      for (const pending of questions.values()) pending.settle({});
      approvals.clear();
      questions.clear();
      notify();
    },

    /** What is waiting for the user in this chat (for the approvals inbox). */
    list,

    /** Show the waiting approvals and questions again (the chat just became the open chat). */
    replay(): void {
      for (const item of list()) {
        if (item.kind === 'approval') emit('agent:approval-needed', { id: item.id, type: item.type, details: item.details, ...originOf(item) });
        else emit('agent:qa-needed', { id: item.id, questions: item.questions, ...originOf(item) });
      }
    },

    /** Hear whether anything is waiting, now and on every change; returns the call that stops it. */
    watch(next: (waiting: boolean) => void): () => void {
      listener = next;
      notify();
      return () => { if (listener === next) listener = undefined; };
    },
  };
}

export type PendingPrompts = ReturnType<typeof createPendingPrompts>;
