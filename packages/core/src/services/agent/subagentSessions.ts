/**
 * Specialists that have reported and can still be asked a follow-up (`message_subagent`). A kept
 * specialist holds its whole conversation, so only the newest few per chat are kept; an older one
 * is simply gone and a follow-up to it is refused.
 */
import type { AgentInstance } from '../../types/agent_instance.js';
import type { AgentRole } from '../../types/agent.js';

/** Specialists kept per chat for follow-ups. */
export const MAX_KEPT_SPECIALISTS = 8;

export interface KeptSpecialist {
  agent: AgentInstance;
  role: AgentRole;
  /** The name shown for it. */
  title: string;
  /** Tool rounds it may use for one message. */
  rounds: number;
  /** What closes its run (see `SpecialistJob.finish`); a follow-up ends with the same step. */
  finish?: () => { note?: string; reusable?: boolean };
}

const kept = new Map<string, Map<string, KeptSpecialist>>();

/**
 * Keep a specialist for follow-ups. Keeping one again moves it to the newest position.
 *
 * @param owner The chat it works for
 * @param id Subagent identifier
 * @param specialist The agent and how it runs
 */
export function keepSpecialist(owner: string, id: string, specialist: KeptSpecialist): void {
  const ofChat = kept.get(owner) ?? new Map<string, KeptSpecialist>();
  ofChat.delete(id);
  ofChat.set(id, specialist);
  for (const oldest of [...ofChat.keys()].slice(0, Math.max(0, ofChat.size - MAX_KEPT_SPECIALISTS))) ofChat.delete(oldest);
  kept.set(owner, ofChat);
}

/** A chat's kept specialist, or undefined. Another chat's specialist looks like a missing one. */
export function keptSpecialist(owner: string, id: string): KeptSpecialist | undefined {
  return kept.get(owner)?.get(id);
}

/** Ids of the specialists a chat can still message, oldest first. */
export function keptSpecialistIds(owner: string): string[] {
  return [...(kept.get(owner)?.keys() ?? [])];
}

/** The chat is gone: release its specialists. */
export function forgetSpecialists(owner: string): void {
  kept.delete(owner);
}
