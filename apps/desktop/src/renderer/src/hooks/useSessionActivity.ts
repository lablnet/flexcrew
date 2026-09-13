import { useEffect, useState } from 'react';
import { NO_SESSION_ACTIVITY, type SessionActivity } from '../../../shared/sessionActivity.js';

/** Which chats are working, waiting for the user or finished in the background (from the host). */
export function useSessionActivity(): SessionActivity {
  const [activity, setActivity] = useState<SessionActivity>(NO_SESSION_ACTIVITY);
  useEffect(() => {
    let live = true;
    const unsubscribe = window.agentApi.onSessionActivity(next => { if (live) setActivity(next); });
    void window.agentApi.getSessionActivity().then(next => { if (live) setActivity(next); }).catch(() => {});
    return () => { live = false; unsubscribe(); };
  }, []);
  return activity;
}
