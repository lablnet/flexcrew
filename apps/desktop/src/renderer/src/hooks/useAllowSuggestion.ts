import { useCallback, useEffect, useState } from 'react';
import type { PendingApproval } from '../../../shared/types/approval.js';

/**
 * The "always allow this read-only command" offer of a waiting approval, when the host has one:
 * the button's text and the action. The host decides what is offered and what is saved; taking
 * the offer also allows the command that is waiting.
 */
export function useAllowSuggestion(approval: PendingApproval): { label: string | null; accept: () => void } {
  const [label, setLabel] = useState<string | null>(null);
  const { id, type } = approval;

  useEffect(() => {
    setLabel(null);
    // Only commands can have this offer; other kinds are not asked about.
    if (type !== 'shell') return undefined;
    let current = true;
    void window.agentApi.approvalSuggestion(id).then(
      suggestion => { if (current) setLabel(suggestion?.label ?? null); },
      () => undefined,
    );
    return () => { current = false; };
  }, [id, type]);

  // The approval disappears when the host settles it; a failed call leaves it waiting as it was.
  const accept = useCallback(() => { void window.agentApi.approveReadOnlyAlways(id).catch(() => undefined); }, [id]);
  return { label, accept };
}
