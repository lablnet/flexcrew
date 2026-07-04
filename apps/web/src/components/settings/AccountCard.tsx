import { Download, Trash2 } from 'lucide-react';
import { AppDialog, InlineError } from '@flexcrew/ui';
import { useAccount } from '../../hooks/useAccount.js';

const input = 'w-full rounded-lg border border-white/10 bg-surface-input px-3 py-2 text-sm text-white outline-none focus:border-brand';
const secondary = 'inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/10 bg-transparent px-3 py-1.5 text-sm text-white hover:bg-white/[0.06] disabled:opacity-50';

export function AccountCard({ email, onDeleted }: { email: string | undefined; onDeleted: () => void }) {
  const account = useAccount(email, onDeleted);
  return (
    <section aria-label="Account" className="space-y-3 rounded-2xl border border-white/10 bg-surface-card p-4">
      <div>
        <h2 className="m-0 text-sm font-semibold text-white">Account</h2>
        <p className="m-0 mt-0.5 text-xs text-subtle">{email}</p>
      </div>
      <form onSubmit={(event) => { event.preventDefault(); void account.save(); }} className="space-y-2">
        <label className="block text-xs text-subtle">
          Display name
          <input className={input} value={account.name} maxLength={80} onChange={(event) => account.setName(event.target.value)} placeholder="Optional" />
        </label>
        <div className="flex items-center gap-3">
          <button type="submit" disabled={!account.dirty || account.busy !== null} className="cursor-pointer rounded-lg border-0 bg-brand px-3 py-1.5 text-sm font-medium text-brand-on hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50">
            {account.busy === 'save' ? 'Saving…' : 'Save'}
          </button>
          {account.message && <span role="status" className="text-xs text-emerald-400">{account.message}</span>}
        </div>
      </form>
      {account.error && !account.confirming && <InlineError message={account.error} />}
      <div className="flex flex-wrap gap-2 border-t border-white/[0.06] pt-3">
        <button type="button" onClick={() => void account.exportData()} disabled={account.busy !== null} className={secondary}><Download className="h-4 w-4" /> Export my data</button>
        <button type="button" onClick={account.startDelete} className={`${secondary} text-red-400`}><Trash2 className="h-4 w-4" /> Delete account…</button>
      </div>

      <AppDialog
        open={account.confirming}
        onOpenChange={(open) => { if (!open && account.busy === null) account.cancelDelete(); }}
        title="Delete your account?"
        description="This permanently deletes your chats, workspaces, files and saved keys. It cannot be undone."
        footer={(
          <>
            <button type="button" onClick={account.cancelDelete} className={secondary}>Cancel</button>
            <button type="button" disabled={!account.canDelete} onClick={() => void account.confirmDelete()} className="cursor-pointer rounded-lg border-0 bg-red-600 px-3 py-1.5 text-sm font-medium text-solid hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50">
              {account.busy === 'delete' ? 'Deleting…' : 'Delete everything'}
            </button>
          </>
        )}
      >
        <label className="block text-xs text-subtle">
          Type <strong className="text-white">{email}</strong> to confirm
          <input className={input} value={account.confirmEmail} onChange={(event) => account.setConfirmEmail(event.target.value)} autoComplete="off" />
        </label>
        {account.error && <div className="mt-3"><InlineError message={account.error} /></div>}
      </AppDialog>
    </section>
  );
}
