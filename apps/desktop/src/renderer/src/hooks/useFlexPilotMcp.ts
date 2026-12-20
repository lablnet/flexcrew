import { useCallback, useEffect, useState } from 'react';
import type { FlexPilotMcpInfo } from '../../../shared/types/flexPilotBar.js';

/** How to set up an AI agent to use Flex Pilot over MCP, for Settings: read it and copy its parts. */
export function useFlexPilotMcp() {
  const [info, setInfo] = useState<FlexPilotMcpInfo | null>(null);
  const [copied, setCopied] = useState<'claudeCode' | 'json' | 'alias' | null>(null);

  const load = useCallback(() => {
    void window.agentApi.flexPilotMcpInfo().then(setInfo).catch(() => undefined);
  }, []);
  // Read again when the window comes back to the front: the switch above may have been saved meanwhile.
  useEffect(() => {
    load();
    window.addEventListener('focus', load);
    return () => window.removeEventListener('focus', load);
  }, [load]);

  const copy = useCallback(async (which: 'claudeCode' | 'json' | 'alias') => {
    const text = info?.[which];
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(which);
    } catch {
      setCopied(null);
    }
  }, [info]);

  return { info, copy, copied, refresh: load };
}
