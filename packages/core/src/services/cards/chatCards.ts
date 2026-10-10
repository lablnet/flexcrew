/**
 * Chat cards: structured results a host can draw as a card instead of text (context usage now;
 * findings, test results and task cards later). A card travels as a fenced block in the message:
 *
 *     ```flexcrew-card
 *     {"type":"context-usage","data":{...}}
 *     ```
 *
 * so it survives history, export and hosts that do not draw cards (they show the block).
 *
 * Message text is untrusted: a model reply can contain the same block. So a card is display-only.
 * Each type has its own validator (hosts must run it before drawing), unknown types and oversized
 * blocks are not cards, and a card must never grant anything: any button on one goes through the
 * same checked path as the equivalent typed request.
 */

export const CHAT_CARD_LANGUAGE = 'flexcrew-card';
export const CONTEXT_USAGE_CARD = 'context-usage';
export const REVIEW_FINDINGS_CARD = 'review-findings';
export const SUGGESTED_TASK_CARD = 'suggested-task';
export const DESIGN_COMPARE_CARD_TYPE = 'design-compare';
export const NESTED_SESSION_CARD = 'nested-session';

/** Card types hosts may draw. A type is added here together with its validator. */
export const CHAT_CARD_TYPES: readonly string[] = [CONTEXT_USAGE_CARD, REVIEW_FINDINGS_CARD, SUGGESTED_TASK_CARD, DESIGN_COMPARE_CARD_TYPE, NESTED_SESSION_CARD];

const MAX_CARD_CHARS = 20_000;

export interface ChatCard {
  type: string;
  data: unknown;
}

export function encodeChatCard(type: string, data: unknown): string {
  if (!CHAT_CARD_TYPES.includes(type)) throw new Error(`Unknown card type: ${type}`);
  const body = JSON.stringify({ type, data });
  if (body.length > MAX_CARD_CHARS) throw new Error('Card data is too large.');
  return `\`\`\`${CHAT_CARD_LANGUAGE}\n${body}\n\`\`\``;
}

/** The card in a fenced block, or null when the block is not a well-formed card of a known type. */
export function parseChatCard(language: string | undefined, code: string): ChatCard | null {
  if (language !== CHAT_CARD_LANGUAGE || code.length > MAX_CARD_CHARS) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(code);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  const { type, data } = parsed as { type?: unknown; data?: unknown };
  if (typeof type !== 'string' || !CHAT_CARD_TYPES.includes(type)) return null;
  return { type, data };
}

/**
 * The card block inside a longer text (a tool result that ends with a card), or null. Hosts use it
 * to draw the card of the few tools that return one; the block is still validated when drawn.
 */
export function chatCardBlockIn(text: string): string | null {
  const start = text.lastIndexOf(`\`\`\`${CHAT_CARD_LANGUAGE}\n`);
  if (start < 0) return null;
  const end = text.indexOf('\n```', start + CHAT_CARD_LANGUAGE.length + 4);
  if (end < 0) return null;
  const block = text.slice(start, end + 4);
  return parseChatCard(CHAT_CARD_LANGUAGE, block.slice(CHAT_CARD_LANGUAGE.length + 4, -4)) ? block : null;
}
