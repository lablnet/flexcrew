import { Link } from 'react-router-dom';
import { InlineError } from '@flexcrew/ui';
import { useAuthForm, type AuthMode } from '../../hooks/useAuthForm.js';

const COPY: Record<AuthMode, { title: string; cta: string }> = {
  login: { title: 'Welcome back', cta: 'Sign in' },
  signup: { title: 'Create your account', cta: 'Sign up' },
  reset: { title: 'Reset your password', cta: 'Send reset link' },
};

const inputClass = 'w-full rounded-lg border border-white/10 bg-surface-input px-3 py-2 text-sm text-white outline-none focus:border-brand';

/** Presentational auth form: all state and Supabase calls live in `useAuthForm`. */
export function AuthForm({ mode }: { mode: AuthMode }) {
  const form = useAuthForm(mode);
  const { title, cta } = COPY[mode];

  return (
    <form onSubmit={form.submit} className="w-full max-w-sm space-y-4 rounded-2xl border border-white/10 bg-surface-card p-6">
      <h1 className="m-0 text-xl font-semibold text-white">{title}</h1>
      <label className="block text-xs text-subtle">
        Email
        <input className={inputClass} type="email" required autoComplete="email" value={form.email} onChange={(e) => form.setEmail(e.target.value)} />
      </label>
      {mode !== 'reset' && (
        <label className="block text-xs text-subtle">
          Password
          <input className={inputClass} type="password" required minLength={8} autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
            value={form.password} onChange={(e) => form.setPassword(e.target.value)} />
        </label>
      )}
      {form.error && <InlineError message={form.error} />}
      {form.notice && <p className="m-0 text-xs text-emerald-400">{form.notice}</p>}
      <button type="submit" disabled={form.busy} className="w-full cursor-pointer rounded-lg border-0 bg-brand px-3 py-2 text-sm font-medium text-brand-on transition hover:bg-brand-hover disabled:opacity-60">
        {form.busy ? 'Please wait…' : cta}
      </button>
      <nav className="flex justify-between text-xs text-subtle">
        {mode === 'login' ? <Link to="/signup">Create account</Link> : <Link to="/login">Back to sign in</Link>}
        {mode === 'login' && <Link to="/reset-password">Forgot password?</Link>}
      </nav>
    </form>
  );
}
