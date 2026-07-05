import { useCallback, useMemo, useState } from 'react';
import type { DesignDocument } from '@flexcrew/core/types/design.js';
import { codeItBlockedReason, designSummaryLine } from '../lib/designHandoff.js';

/**
 * State and action for the "Code it" button. The host packages the design and opens a Code chat
 * (see `main/designHandoff.ts`); the app then follows the new chat through its normal state events.
 */
export function useDesignHandoff(document: DesignDocument | null | undefined, processing: boolean) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const blockedReason = useMemo(() => codeItBlockedReason(document, processing), [document, processing]);
  const summary = useMemo(() => designSummaryLine(document), [document]);

  const codeIt = useCallback(async () => {
    if (busy || blockedReason) return;
    setBusy(true);
    setError(null);
    try {
      await window.agentApi.handoffDesignToCode();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : 'Could not start the code chat.');
    } finally {
      setBusy(false);
    }
  }, [busy, blockedReason]);

  return { busy, error, blockedReason, summary, canCodeIt: !blockedReason && !busy, codeIt, clearError: () => setError(null) };
}
