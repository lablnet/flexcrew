import { createContext } from 'react';
import { NO_SESSION_ACTIVITY, type SessionActivity } from '../../../shared/sessionActivity.js';

/**
 * Which chats are working, waiting for the user or finished in the background. The app shell reads
 * it from the host once (`useSessionActivity`) and shares it here, so things drawn many times in a
 * conversation (a nested-chat card) do not each open their own subscription. Where no shell
 * provides it (a chat in its own window) nothing is known and cards show a chat as idle.
 */
export const SessionActivityContext = createContext<SessionActivity>(NO_SESSION_ACTIVITY);
