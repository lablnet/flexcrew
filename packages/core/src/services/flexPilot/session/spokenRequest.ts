/**
 * Whether words spoken while the bar listened were meant for Flex Pilot. Someone else talking, a
 * video, or the user speaking to a person in the room is not a task: a text-only question to the
 * decider (`addressed_to_agent`) judges it before a spoken task starts. It fails closed, as in the
 * reference: an answer below the threshold, no answer, or no answer in time starts nothing, and
 * the words stay where the user can start them on purpose. Typed tasks are never asked about.
 */
import type { Decider } from '../decide/decider.js';
import { addressedToAgent } from '../decide/questions.js';
import { PILOT_NAME } from '../product.js';

export const ADDRESSED = {
  threshold: 0.5,
  /** The question is short; a decider that takes longer is not waited for. */
  timeoutMs: 4000,
} as const;

export const NOT_ADDRESSED = `that did not sound like a request for ${PILOT_NAME}; press Start to run it anyway`;
export const ADDRESSED_UNKNOWN = `${PILOT_NAME} could not tell whether that was meant for it; press Start to run it`;

/** Why the spoken `text` should not start a task, or null when it was meant for Flex Pilot. */
export async function spokenRequestProblem(decider: Decider, text: string, signal?: AbortSignal): Promise<string | null> {
  const timeout = AbortSignal.timeout(ADDRESSED.timeoutMs);
  const both = signal ? AbortSignal.any([signal, timeout]) : timeout;
  try {
    const [answer] = await Promise.race([
      decider.decide([addressedToAgent()], { text }, both),
      new Promise<never>((_, reject) => both.addEventListener('abort', () => reject(new Error('no answer in time')), { once: true })),
    ]);
    const p = answer?.probability;
    if (typeof p !== 'number') return ADDRESSED_UNKNOWN;
    return p >= ADDRESSED.threshold ? null : NOT_ADDRESSED;
  } catch {
    return ADDRESSED_UNKNOWN;
  }
}
