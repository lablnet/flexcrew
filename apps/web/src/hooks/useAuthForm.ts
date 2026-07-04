import { useCallback, useState, type FormEvent } from 'react';
import { supabase } from '../lib/supabase.js';

export type AuthMode = 'login' | 'signup' | 'reset';

export interface AuthFormState {
  email: string;
  password: string;
  busy: boolean;
  error: string | null;
  /** Success message (e.g. "check your email"). */
  notice: string | null;
  setEmail: (value: string) => void;
  setPassword: (value: string) => void;
  submit: (event: FormEvent) => Promise<void>;
}

/** Form state and Supabase calls for login, signup and password-reset-request. */
export function useAuthForm(mode: AuthMode): AuthFormState {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const submit = useCallback(async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      if (mode === 'login') {
        const { error: failure } = await supabase.auth.signInWithPassword({ email, password });
        if (failure) setError(failure.message);
      } else if (mode === 'signup') {
        const { data, error: failure } = await supabase.auth.signUp({ email, password });
        if (failure) setError(failure.message);
        else if (!data.session) setNotice('Check your email to confirm your account.');
      } else {
        const { error: failure } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin });
        if (failure) setError(failure.message);
        else setNotice('If that email has an account, a reset link is on its way.');
      }
    } finally {
      setBusy(false);
    }
  }, [mode, email, password]);

  return { email, password, busy, error, notice, setEmail, setPassword, submit };
}
