import { InlineError } from '@flexcrew/ui';
import { usePasswordUpdate } from '../hooks/usePasswordUpdate.js';

const inputClass = 'w-full rounded-lg border border-white/10 bg-surface-input px-3 py-2 text-sm text-white outline-none focus:border-brand';

/** Shown after a password-reset link is opened. The user is signed in only so they can set a new password. */
export function UpdatePasswordPage({ onDone }: { onDone: () => void }) {
  const form = usePasswordUpdate(onDone);
  return (
    <main className="flex min-h-full items-center justify-center bg-surface-canvas p-6">
      <form onSubmit={form.submit} className="w-full max-w-sm space-y-4 rounded-2xl border border-white/10 bg-surface-card p-6">
        <h1 className="m-0 text-xl font-semibold text-white">Choose a new password</h1>
        <label className="block text-xs text-subtle">
          New password
          <input className={inputClass} type="password" autoComplete="new-password" value={form.password} onChange={(event) => form.setPassword(event.target.value)} />
        </label>
        <label className="block text-xs text-subtle">
          Confirm password
          <input className={inputClass} type="password" autoComplete="new-password" value={form.confirm} onChange={(event) => form.setConfirm(event.target.value)} />
        </label>
        {form.error && <InlineError title="Check your password" message={form.error} />}
        <button type="submit" disabled={!form.canSubmit} className="w-full cursor-pointer rounded-lg border-0 bg-brand px-3 py-2 text-sm font-medium text-brand-on transition hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50">
          {form.busy ? 'Saving…' : 'Update password'}
        </button>
      </form>
    </main>
  );
}
