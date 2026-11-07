import { useEffect, useState } from 'react';
import { useApi } from './useApi.js';
import { usageLabel } from '../lib/usageLabel.js';

/** Today's token use as a short label, or null while loading / on failure. */
export function useUsageToday(): string | null {
  const api = useApi();
  const [label, setLabel] = useState<string | null>(null);
  useEffect(() => { api.usageToday().then((u) => setLabel(usageLabel(u))).catch(() => undefined); }, [api]);
  return label;
}
