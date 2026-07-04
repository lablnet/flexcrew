import { useState, type FormEvent } from 'react';
import { supabase } from '../lib/supabase.js';

const MIN_LENGTH = 8;

/** Form state for choosing a new password after following a reset link. */
export function usePasswordUpdate(onDone: () => void) {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const problem = password.length > 0 && password.length < MIN_LENGTH ? `Use at least ${MIN_LENGTH} characters.`
    : confirm.length > 0 && confirm !== password ? 'The passwords do not match.' : null;
  const canSubmit = password.length >= MIN_LENGTH && confirm === password && !busy;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!canSubmit) return;
    setBusy(true);
    setError(null);
    const { error: failure } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (failure) setError(failure.message); else onDone();
  };

  return { password, setPassword, confirm, setConfirm, busy, error: error ?? problem, canSubmit, submit };
}
