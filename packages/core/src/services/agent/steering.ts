/**
 * Steering: a message the user sends while the agent is working, handed to the agent at its next
 * step instead of waiting for the turn to end. The host adds it here; the agent graph takes it
 * right before its next model call and it becomes an ordinary user message of the conversation.
 *
 * A message that the turn never got to (the turn ended first, or was stopped) is still the
 * host's: it clears what is left when the turn ends and sends the message the normal way. So a
 * message is delivered exactly once, by one of the two routes.
 *
 * The waiting messages live on the agent itself (`pendingSteering`), so they belong to exactly one
 * chat's agent and go when it does. The list is empty outside a turn.
 */

export interface SteeringMessage {
  /** The host's id for the message; it becomes the id of the user message in the conversation. */
  id: string;
  text: string;
}

export const STEERING_LIMITS = {
  /** Messages that can wait for the agent's next step at once. */
  waiting: 5,
  textChars: 20_000,
} as const;

/** What steering needs of an agent: the place its waiting messages are kept. */
export interface SteeringTarget {
  pendingSteering?: SteeringMessage[];
}

/**
 * Hand a message to an agent's running turn.
 *
 * @param agent The chat's agent
 * @param message The message
 * @returns False when it cannot be taken (empty, too long, too many waiting, or already waiting)
 */
export function addSteering(agent: SteeringTarget, message: SteeringMessage): boolean {
  const text = message.text.trim();
  const current = agent.pendingSteering ?? [];
  if (!message.id || !text || text.length > STEERING_LIMITS.textChars) return false;
  if (current.length >= STEERING_LIMITS.waiting || current.some((item) => item.id === message.id)) return false;
  agent.pendingSteering = [...current, { id: message.id, text }];
  return true;
}

/** Take everything waiting for an agent, oldest first; nothing is left waiting afterwards. */
export function takeSteering(agent: SteeringTarget): SteeringMessage[] {
  const taken = agent.pendingSteering ?? [];
  agent.pendingSteering = undefined;
  return taken;
}

/** Withdraw one waiting message (the user removed it). True when it was still waiting. */
export function withdrawSteering(agent: SteeringTarget, id: string): boolean {
  const current = agent.pendingSteering ?? [];
  const left = current.filter((item) => item.id !== id);
  if (left.length === current.length) return false;
  agent.pendingSteering = left;
  return true;
}

/** Whether anything is waiting for the agent's next step. */
export function hasSteering(agent: SteeringTarget): boolean {
  return (agent.pendingSteering?.length ?? 0) > 0;
}

/** The note the model gets with a steered message, so it reads it as a change of course and not as a new task. */
export const STEERING_NOTE =
  'The user sent this while you were working. Take it into account from here on: adjust what you are doing if it changes the task, and otherwise finish what you were doing. Do not start over.';
