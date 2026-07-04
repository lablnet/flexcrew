import type { Session } from '@supabase/supabase-js';
import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase.js';

export interface AuthState {
  session: Session | null;
  /** True until the first session lookup finishes, so guards don't flash the login page. */
  loading: boolean;
  /** True after the user opened a password-reset link: they hold a session but must choose a new password first. */
  recovering: boolean;
  finishRecovery: () => void;
  signOut: () => Promise<void>;
}

/** Current Supabase session, kept in sync with sign-in, sign-out and token refresh. */
export function useAuth(): AuthState {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [recovering, setRecovering] = useState(false);

  useEffect(() => {
    let active = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      setSession(data.session);
      setLoading(false);
    });
    const { data: subscription } = supabase.auth.onAuthStateChange((event, next) => {
      setSession(next);
      if (event === 'PASSWORD_RECOVERY') setRecovering(true);
    });
    return () => {
      active = false;
      subscription.subscription.unsubscribe();
    };
  }, []);

  return { session, loading, recovering, finishRecovery: () => setRecovering(false), signOut: async () => { await supabase.auth.signOut(); } };
}
