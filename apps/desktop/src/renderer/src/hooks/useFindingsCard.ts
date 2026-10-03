import { useCallback, useContext, useMemo, useState } from 'react';
import { useMessageQueueApi } from '@flexcrew/ui';
import { fixAllFindingsMessage, fixFindingMessage, groupFindingsByFile, type Finding, type ReviewFindings } from '@flexcrew/core/services/review/findings.js';
import { isTestRunReview, rerunFailedTestsMessage } from '@flexcrew/core/services/testing/testFindings.js';
import { MainChatSessionContext } from '../contexts/InSideChatContext.js';
import { dispatchAppCommand } from '../lib/appCommands.js';
import { createSessionMemory } from '../lib/sessionMemory.js';

export type FindingState = 'open' | 'dismissed' | 'sent';
type ClosedState = Record<string, 'dismissed' | 'sent'>;
// What was dismissed or sent on a review, by chat; forgotten when the chat is deleted.
const remembered = createSessionMemory<ClosedState>();

/**
 * Actions of a review-findings card. "Fix" sends an ordinary message through the chat's queue,
 * exactly as if the user had typed it; a card can do nothing a typed message cannot. Dismissing
 * and "sent" are remembered only while the card is on screen.
 */
export function useFindingsCard(review: ReviewFindings) {
  const queue = useMessageQueueApi();
  // The transcript re-renders (and remounts cards) as messages arrive, so what was dismissed or
  // sent is kept per review for as long as the app is open, not per mounted card.
  const key = useMemo(() => review.findings.map(finding => `${finding.id}|${finding.file}|${finding.line}|${finding.summary}`).join('\n'), [review.findings]);
  const chat = useContext(MainChatSessionContext);
  const [closed, setClosedState] = useState<ClosedState>(() => remembered.get(chat, key) ?? {});
  const setClosed = useCallback((update: (current: ClosedState) => ClosedState) => setClosedState(current => {
    const next = update(current);
    remembered.set(chat, key, next);
    return next;
  }), [chat, key]);
  const open = useMemo(() => review.findings.filter(finding => !closed[finding.id]), [review.findings, closed]);

  const mark = useCallback((ids: readonly string[], state: 'dismissed' | 'sent') =>
    setClosed(current => ({ ...current, ...Object.fromEntries(ids.map(id => [id, state])) })), []);

  const fix = useCallback((finding: Finding) => {
    if (queue.submit(fixFindingMessage(finding))) mark([finding.id], 'sent');
  }, [queue, mark]);

  const fixAll = useCallback(() => {
    if (open.length && queue.submit(fixAllFindingsMessage(open))) mark(open.map(finding => finding.id), 'sent');
  }, [open, queue, mark]);

  const dismissAll = useCallback(() => { if (open.length) mark(open.map(finding => finding.id), 'dismissed'); }, [open, mark]);

  const rerun = useCallback(() => {
    if (open.length && queue.submit(rerunFailedTestsMessage(open))) mark(open.map(finding => finding.id), 'sent');
  }, [open, queue, mark]);

  return {
    isTestRun: useMemo(() => isTestRunReview(review), [review]),
    rerun,
    dismissAll,
    groups: useMemo(() => groupFindingsByFile(review.findings), [review.findings]),
    openCount: open.length,
    stateOf: (finding: Finding): FindingState => closed[finding.id] ?? 'open',
    fix,
    fixAll,
    dismiss: useCallback((finding: Finding) => mark([finding.id], 'dismissed'), [mark]),
    /** Walk through: show the changes, where each file can be read and commented on. */
    /** Show one finding: the Changes view on its file. */
    show: useCallback((finding: Finding) => dispatchAppCommand({ type: 'open-changes', file: finding.file }), []),
    walkThrough: useCallback(() => dispatchAppCommand({ type: 'open-changes' }), []),
  };
}
