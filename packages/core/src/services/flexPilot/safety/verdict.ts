/** What the safety rules decide about one command. */

export type SafetyAction = 'allow' | 'confirm' | 'deny';

export interface SafetyVerdict {
  action: SafetyAction;
  /** Plain words for the user and the log: `deletes: cmd+delete`, `dangerous shell text`. */
  reason: string;
  /** Risk score on 0..1 when a decider scored the command. */
  risk?: number | null;
  /** How long the risk decision took. */
  decisionMs?: number | null;
  /** Which decider answered (`fast path`, `local`, a model id). */
  backend?: string;
  /** Allowed by the fast path, without a decider call. */
  fast?: boolean;
  /** The rules asked the user about it or refused it, whatever happened after (kept in the flagged-step record). */
  flagged?: boolean;
  /** The user was asked about it (whatever they answered). */
  asked?: boolean;
}

export function verdict(action: SafetyAction, reason = '', extra: Omit<SafetyVerdict, 'action' | 'reason'> = {}): SafetyVerdict {
  return { action, reason, ...extra };
}
