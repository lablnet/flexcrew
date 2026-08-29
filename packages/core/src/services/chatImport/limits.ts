/** Limits shared by both export parsers, so an export cannot exhaust memory or the database. */
export const CHAT_IMPORT_LIMITS = {
  maxConversations: 20_000,
  maxMessagesPerConversation: 5_000,
  /**
   * Longer messages are cut, with a note, rather than rejected. Kept well below a model's context
   * so the newest messages of a continued chat still fit after compaction.
   */
  maxMessageChars: 50_000,
  /** Pasted text and document extracts kept with a message. */
  maxAttachmentChars: 20_000,
  maxTitleChars: 200,
} as const;

const TRUNCATED_NOTE = '\n\n[Message shortened during import]';

/** Trimmed text within the per-message limit. */
export function clampMessageText(text: string): string {
  const trimmed = text.trim();
  if (trimmed.length <= CHAT_IMPORT_LIMITS.maxMessageChars) return trimmed;
  return trimmed.slice(0, CHAT_IMPORT_LIMITS.maxMessageChars) + TRUNCATED_NOTE;
}

/** A single-line title within the limit, or a fallback from the first user message. */
export function importedTitle(title: unknown, firstUserText: string | undefined): string {
  const clean = (value: string) => value.replace(/\s+/g, ' ').trim().slice(0, CHAT_IMPORT_LIMITS.maxTitleChars);
  if (typeof title === 'string' && clean(title)) return clean(title);
  if (firstUserText && clean(firstUserText)) return clean(firstUserText).slice(0, 80);
  return 'Imported chat';
}

/** ISO string for an epoch-seconds number or a date string; undefined when unusable. */
export function isoTime(value: unknown): string | undefined {
  let date: Date | undefined;
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) date = new Date(value * 1000);
  else if (typeof value === 'string' && value.trim()) date = new Date(value);
  if (!date || Number.isNaN(date.getTime())) return undefined;
  // Reject nonsense far outside the range any chat could have been written in.
  const year = date.getUTCFullYear();
  return year >= 2000 && year <= 2200 ? date.toISOString() : undefined;
}

/** Shown in place of turns cut from the start of a very long chat. */
export const EARLIER_MESSAGES_NOTE = '[Earlier messages in this chat were not imported]';

/**
 * Keep the newest turns within the per-chat limit. History must start with a user turn (some
 * providers refuse anything else), so a short note stands in for what was cut or never visible.
 */
export function limitConversation<T extends { role: 'user' | 'assistant'; text: string; createdAt?: string }>(messages: T[]): T[] {
  const kept = messages.slice(-CHAT_IMPORT_LIMITS.maxMessagesPerConversation);
  if (kept[0]?.role !== 'assistant') return kept;
  return [{ role: 'user', text: EARLIER_MESSAGES_NOTE, createdAt: kept[0].createdAt } as T, ...kept.slice(0, CHAT_IMPORT_LIMITS.maxMessagesPerConversation - 1)];
}

/**
 * Join consecutive turns of the same role. Exports split one visible answer into several nodes
 * (for example around a tool call); FlexCrew history alternates user and assistant turns.
 */
export function mergeConsecutive<T extends { role: string; text: string }>(messages: T[]): T[] {
  const merged: T[] = [];
  for (const message of messages) {
    const previous = merged.at(-1);
    if (previous && previous.role === message.role) merged[merged.length - 1] = { ...previous, text: clampMessageText(`${previous.text}\n\n${message.text}`) };
    else merged.push(message);
  }
  return merged;
}
