import { useEffect } from 'react';
import { dispatchAppCommand } from '../lib/appCommands.js';

/**
 * What the Flex Pilot bar asks of the app window: open Settings at Flex Pilot, or start a chat
 * with a finished task's draft in its box. The host checked the draft; it is never sent here.
 */
export function useFlexPilotWindowRequests(): void {
  useEffect(() => window.agentApi.onFlexPilotWindowRequest((request) => {
    if (request.action === 'open-settings') dispatchAppCommand({ type: 'open-settings', section: 'flexPilot' });
    else if (request.action === 'continue-in-chat') dispatchAppCommand({ type: 'start-task', prompt: request.prompt, worktree: false });
  }), []);
}
