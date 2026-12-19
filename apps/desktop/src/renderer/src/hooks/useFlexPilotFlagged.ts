import { useCallback, useEffect, useState } from 'react';
import type { FlaggedStep } from '@flexcrew/core/services/flexPilot/safety/flaggedSteps.js';
import { flaggedRows } from '../lib/flexPilot.js';
import { ipcErrorMessage } from '../lib/ipcError.js';

/** The record of steps Flex Pilot's safety rules flagged, for Settings: read it and delete it. */
export function useFlexPilotFlagged() {
  const [steps, setSteps] = useState<FlaggedStep[]>([]);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    void window.agentApi.flexPilotFlaggedSteps().then(setSteps).catch(() => undefined);
  }, []);

  const clear = useCallback(async () => {
    try {
      await window.agentApi.flexPilotClearFlaggedSteps();
      setSteps([]);
      setMessage('The record was deleted.');
    } catch (e) {
      setMessage(ipcErrorMessage(e, 'The record could not be deleted.'));
    }
  }, []);

  return { rows: flaggedRows(steps), canClear: steps.length > 0, clear, message };
}
