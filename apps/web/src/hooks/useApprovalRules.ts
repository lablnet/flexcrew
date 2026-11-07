import { useCallback, useEffect, useState } from 'react';
import { useApi } from './useApi.js';

/** The tools the user chose to always allow, and a way to take that back. */
export function useApprovalRules() {
  const api = useApi();
  const [tools, setTools] = useState<string[]>([]);
  useEffect(() => { api.approvalRules().then((r) => setTools(r.tools)).catch(() => undefined); }, [api]);
  const remove = useCallback(async (tool: string) => {
    await api.removeApprovalRule(tool);
    setTools((current) => current.filter((t) => t !== tool));
  }, [api]);
  return { tools, remove };
}
