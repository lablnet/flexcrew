import { randomUUID } from 'node:crypto';
import type { Database } from '../../../core/ports/database.js';

export interface InteractionRequest {
  kind: 'approval' | 'question';
  title: string;
  details?: string;
  /** Answers offered for a question. */
  options?: readonly string[];
  /** Approvals only: the card may offer "Always allow" for this tool. */
  allowAlways?: boolean;
}

/** What the browser is shown for one pending interaction (also the payload of the `interaction` run event). */
export interface InteractionEventData extends InteractionRequest {
  id: string;
  /** Set when the interaction ended (answered, expired or the run stopped), so the card can go away. */
  resolved?: boolean;
}

const POLL_MS = 500;
export const INTERACTION_TIMEOUT_MS = 10 * 60_000;
export const APPROVED = 'allow';
export const DENIED = 'deny';

/**
 * Lets a run wait for the user. The request is stored in Postgres and announced as a run event; the answer is
 * read back by polling, so it works when the answering request lands on a different API instance than the run.
 */
export class InteractionService {
  constructor(private readonly db: Database, private readonly pollMs = POLL_MS) {}

  /** Resolves with the user's answer, or `null` when the wait timed out or the run was cancelled. */
  async ask(
    run: { id: string; userId: string; signal: AbortSignal; emit: (type: 'interaction', data: InteractionEventData) => void },
    request: InteractionRequest,
    timeoutMs = INTERACTION_TIMEOUT_MS,
  ): Promise<string | null> {
    const id = randomUUID();
    await this.db.query(
      `insert into public.run_interactions (id, run_id, user_id, kind, title, details, options) values ($1, $2, $3, $4, $5, $6, $7::jsonb)`,
      [id, run.id, run.userId, request.kind, request.title.slice(0, 300), (request.details ?? '').slice(0, 20_000), JSON.stringify(request.options ?? [])],
    );
    run.emit('interaction', { id, ...request });

    const deadline = Date.now() + timeoutMs;
    let answer: string | null = null;
    while (!run.signal.aborted && Date.now() < deadline) {
      const [row] = await this.db.query<{ status: string; answer: string | null }>(
        `select status, answer from public.run_interactions where id = $1 and user_id = $2`, [id, run.userId]);
      if (row?.status === 'answered') { answer = row.answer; break; }
      await new Promise<void>((resolve) => { const t = setTimeout(resolve, this.pollMs); run.signal.addEventListener('abort', () => { clearTimeout(t); resolve(); }, { once: true }); });
    }
    if (answer === null) {
      await this.db.query(`update public.run_interactions set status = 'expired' where id = $1 and status = 'pending'`, [id]).catch(() => undefined);
    }
    run.emit('interaction', { id, ...request, resolved: true });
    return answer;
  }

  /** Records the user's answer. Returns false when it is not theirs, is not for this run, or was already answered. */
  async answer(userId: string, runId: string, interactionId: string, answer: string): Promise<boolean> {
    const rows = await this.db.query(
      `update public.run_interactions set status = 'answered', answer = $4, answered_at = now()
        where id = $1 and run_id = $2 and user_id = $3 and status = 'pending' returning id`,
      [interactionId, runId, userId, answer.slice(0, 2000)],
    );
    return rows.length > 0;
  }
}
