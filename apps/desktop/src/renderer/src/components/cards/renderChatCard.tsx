import type { ReactNode } from 'react';
import { CONTEXT_USAGE_CARD, type ChatCard } from '@flexcrew/core/services/cards/chatCards.js';
import { parseContextBreakdown } from '@flexcrew/core/context/breakdown.js';
import { ContextUsageCard } from './ContextUsageCard.js';

/**
 * The cards the desktop draws. Card data comes from message text, so each type is validated here
 * and anything that does not validate falls back to the plain code block (null).
 */
export function renderChatCard(card: ChatCard): ReactNode | null {
  if (card.type === CONTEXT_USAGE_CARD) {
    const breakdown = parseContextBreakdown(card.data);
    return breakdown ? <ContextUsageCard breakdown={breakdown} /> : null;
  }
  return null;
}
