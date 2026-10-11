import { useEffect } from 'react';
import { dispatchAppCommand } from '../lib/appCommands.js';

/** A click on a log watch notification opens the Log watches dialog. */
export function useLogWatchNotifications(): void {
  useEffect(() => window.agentApi.onOpenLogWatches(() => dispatchAppCommand({ type: 'open-log-watches' })), []);
}
