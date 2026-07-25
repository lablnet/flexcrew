import { useCallback, useEffect, useState } from 'react';

/** The output of one dev server, read again every two seconds while it is shown. */
export function useDevServerLogs(name: string, shown: boolean) {
  const [output, setOutput] = useState('');
  const refresh = useCallback(async () => {
    try {
      setOutput(await window.agentApi.devServerLogs(name));
    } catch {
      /* the next read tries again */
    }
  }, [name]);
  useEffect(() => {
    if (!shown) return;
    void refresh();
    const id = setInterval(() => void refresh(), 2000);
    return () => clearInterval(id);
  }, [shown, refresh]);
  return output;
}
