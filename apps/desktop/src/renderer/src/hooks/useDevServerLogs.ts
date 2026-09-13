import { useCallback, useEffect, useState } from 'react';

/** The output of one dev server or task (`read` names which), read again every two seconds while it is shown. */
export function useDevServerLogs(name: string, shown: boolean, read: (name: string) => Promise<string> = window.agentApi.devServerLogs) {
  const [output, setOutput] = useState('');
  const refresh = useCallback(async () => {
    try {
      setOutput(await read(name));
    } catch {
      /* the next read tries again */
    }
  }, [name, read]);
  useEffect(() => {
    if (!shown) return;
    void refresh();
    const id = setInterval(() => void refresh(), 2000);
    return () => clearInterval(id);
  }, [shown, refresh]);
  return output;
}
