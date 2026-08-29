import { useCallback, useRef, useState } from 'react';
import { fundamentalsView, type FundamentalsView } from '../lib/fundamentalsView.js';
import { ipcErrorMessage } from '../lib/ipcError.js';

export type CompanyDetailsState = { loading: true } | { loading: false; view: FundamentalsView } | { loading: false; error: string };

/**
 * Company details per holding, loaded when the user opens them (fundamentals cost extra
 * provider credits). Pressing the button again hides them once they have loaded; a press
 * while they are still loading is ignored.
 */
export function useCompanyDetails() {
  const [details, setDetails] = useState<Record<string, CompanyDetailsState>>({});
  // Mirrors `details` so a click decides open or close from the latest state.
  const current = useRef(details);
  const update = (next: Record<string, CompanyDetailsState>) => {
    current.current = next;
    setDetails(next);
  };

  const toggle = useCallback(async (symbol: string) => {
    const existing = current.current[symbol];
    if (existing && !existing.loading) {
      const { [symbol]: _closed, ...rest } = current.current;
      update(rest);
      return;
    }
    if (existing) return;
    update({ ...current.current, [symbol]: { loading: true } });
    let next: CompanyDetailsState;
    try {
      const outcome = await window.agentApi.getFinanceFundamentals({ symbol });
      next = outcome.ok ? { loading: false, view: fundamentalsView(outcome.value) } : { loading: false, error: outcome.message };
    } catch (error) {
      next = { loading: false, error: ipcErrorMessage(error, 'Could not load company details.') };
    }
    if (current.current[symbol]) update({ ...current.current, [symbol]: next });
  }, []);

  return { details, toggle };
}
