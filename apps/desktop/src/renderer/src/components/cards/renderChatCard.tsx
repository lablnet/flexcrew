import type { ReactNode } from 'react';
import { CONTEXT_USAGE_CARD, NESTED_SESSION_CARD, REVIEW_FINDINGS_CARD, SUGGESTED_TASK_CARD, type ChatCard } from '@flexcrew/core/services/cards/chatCards.js';
import { parseReviewFindings } from '@flexcrew/core/services/review/findings.js';
import { ReviewFindingsCard } from './ReviewFindingsCard.js';
import { normalizeSuggestedTask } from '@flexcrew/core/services/sessions/suggestedTask.js';
import { SuggestedTaskCard } from './SuggestedTaskCard.js';
import { parseContextBreakdown } from '@flexcrew/core/context/breakdown.js';
import { formatUsage, parseUsageTotals } from '@flexcrew/core/services/budget/usageBudget.js';
import { DesignCompareCard } from './DesignCompareCard.js';
import { DESIGN_COMPARE_CARD, parseDesignCompareCard } from '@flexcrew/core/services/design/compareCard.js';
import { ContextUsageCard } from './ContextUsageCard.js';
import { parseNestedSessionCard } from '@flexcrew/core/services/sessions/nestedSession.js';
import { NestedSessionCard } from './NestedSessionCard.js';

/**
 * The cards the desktop draws. Card data comes from message text, so each type is validated here
 * and anything that does not validate falls back to the plain code block (null).
 */
export function renderChatCard(card: ChatCard): ReactNode | null {
  if (card.type === CONTEXT_USAGE_CARD) {
    const breakdown = parseContextBreakdown(card.data);
    const usage = parseUsageTotals((card.data as { usage?: unknown } | null)?.usage);
    return breakdown ? <ContextUsageCard breakdown={breakdown} usage={usage ? formatUsage(usage) : undefined} /> : null;
  }
  if (card.type === REVIEW_FINDINGS_CARD) {
    const review = parseReviewFindings(card.data);
    return review ? <ReviewFindingsCard review={review} /> : null;
  }
  if (card.type === SUGGESTED_TASK_CARD) {
    const task = normalizeSuggestedTask(card.data);
    return task ? <SuggestedTaskCard task={task} /> : null;
  }
  if (card.type === DESIGN_COMPARE_CARD) {
    const compare = parseDesignCompareCard(card.data);
    return compare ? <DesignCompareCard card={compare} /> : null;
  }
  if (card.type === NESTED_SESSION_CARD) {
    const nested = parseNestedSessionCard(card.data);
    return nested ? <NestedSessionCard card={nested} /> : null;
  }
  return null;
}
