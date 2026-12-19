import { useState } from 'react';
import { GitPullRequest } from 'lucide-react';
import type { PullRequestController } from '../../hooks/usePullRequest.js';
import type { ChecksTone } from '../../lib/pullRequest.js';
import { HOST_KIND_CHOICES } from '../../lib/pullRequest.js';

const button = 'inline-flex h-7 cursor-pointer items-center rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 text-xs text-subtle transition hover:bg-white/[0.08] hover:text-white disabled:cursor-default disabled:opacity-40';
const field = 'w-full rounded-lg border border-white/10 bg-surface-input px-2.5 py-1.5 text-xs text-white outline-none focus:border-brand/50';
const OTHER_TONES = { open: 'text-emerald-400', draft: 'text-subtle', merged: 'text-purple-400', closed: 'text-red-400' } as const;
const tones: Record<ChecksTone, string> = { good: 'text-emerald-400', bad: 'text-red-400', busy: 'text-amber-300', quiet: 'text-subtle' };

/** Pull request of the chat's branch: state and checks, create, auto-fix and merge when ready. Markup only. */
export function PullRequestBar({ pr }: { pr: PullRequestController }) {
  const { model } = pr;
  return (
    <section aria-label="Pull request" className="shrink-0 border-b border-white/[0.08] bg-surface-elevated px-4 py-2">
      <div className="flex flex-wrap items-center gap-2">
        <GitPullRequest size={14} className={`shrink-0 ${tones[model.tone]}`} />
        {model.link && (
          <button type="button" onClick={() => pr.openLink(model.link!.url)} title="Open the pull request in your browser" className="cursor-pointer border-0 bg-transparent p-0 text-xs font-medium text-indigo-300 hover:underline">{model.link.label}</button>
        )}
        <span className={`min-w-0 flex-1 truncate text-xs ${tones[model.tone]}`}>{model.text}</span>
        {model.canAutoFix && (
          <button type="button" role="switch" aria-checked={pr.autoFix} aria-label="Auto-fix" onClick={pr.toggleAutoFix} disabled={pr.busy}
            title="When a check fails or a collaborator comments, send the details to this chat so the assistant fixes it (at most 3 times)"
            className={`${button} ${pr.autoFix ? '!border-brand/40 !bg-brand/20 !text-white' : ''}`}>Auto-fix {pr.autoFix ? 'on' : 'off'}</button>
        )}
        {model.canMergeWhenReady && (
          <button type="button" onClick={pr.mergeWhenReady} disabled={pr.busy} title="Let the host merge this pull request by itself once its checks pass" className={button}>Merge when ready</button>
        )}
        {model.canCreate && !pr.form && (
          <button type="button" onClick={pr.startCreate} disabled={pr.busy} title="Push this branch and open a pull request" className={button}>{model.createLabel}</button>
        )}
        <button type="button" onClick={() => void pr.refresh()} disabled={pr.busy} title="Check the pull request again" className={button}>Check</button>
      </div>
      {pr.others.length > 0 && (
        <div aria-label="Other pull requests of this chat" className="mt-1 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-subtle">
          <span className="shrink-0">Also in this chat:</span>
          {pr.others.map(other => (
            <button key={other.url} type="button" onClick={() => pr.openOther(other.url)} title={`${other.name}: ${other.title} (${other.state}) — open in your browser`}
              className={`max-w-[16rem] cursor-pointer truncate border-0 bg-transparent p-0 hover:underline ${OTHER_TONES[other.state]}`}>
              {other.name}{other.state === 'open' || other.state === 'draft' ? '' : ` · ${other.state}`}
            </button>
          ))}
        </div>
      )}
      {model.askHostKind && (
        <label className="mt-1 flex items-center gap-2 text-[11px] text-subtle">
          What kind of server is {model.askHostKind.host}?
          <select aria-label="Kind of Git server" defaultValue="" disabled={pr.busy} onChange={event => { if (event.target.value) pr.chooseHostKind(model.askHostKind!.host, event.target.value); }} className="rounded-lg border border-white/10 bg-surface-input px-2 py-1 text-xs text-white">
            <option value="" disabled>Choose…</option>
            {HOST_KIND_CHOICES.map(choice => <option key={choice.kind} value={choice.kind}>{choice.label}</option>)}
          </select>
        </label>
      )}
      {model.askToken && <TokenField busy={pr.busy} label={model.askToken.kind === 'bitbucket-server' ? 'Bitbucket Server' : 'Bitbucket'} onSave={token => pr.saveToken(model.askToken!.kind, model.askToken!.host, token)} />}
      {model.failingChecks.length > 0 && <p aria-label="Failing checks" className="m-0 mt-1 truncate text-[11px] text-red-400" title={model.failingChecks.join(', ')}>Failing: {model.failingChecks.join(', ')}</p>}
      {(pr.error || model.hint) && <p className={`m-0 mt-1 text-[11px] ${pr.error ? 'text-amber-300' : 'text-subtle'}`}>{pr.error ?? model.hint}</p>}
      {pr.form && (
        <form className="mt-2 flex flex-col gap-1.5" onSubmit={event => { event.preventDefault(); pr.submit(); }}>
          <input aria-label="Pull request title" value={pr.form.title} maxLength={250} placeholder="Title" onChange={event => pr.setForm({ ...pr.form!, title: event.target.value })} className={field} />
          <textarea aria-label="Pull request description" value={pr.form.body} rows={4} placeholder="Description" onChange={event => pr.setForm({ ...pr.form!, body: event.target.value })} className={`${field} resize-y`} />
          <div className="flex items-center gap-2">
            <label className="flex cursor-pointer items-center gap-1.5 text-xs text-subtle">
              <input type="checkbox" checked={pr.form.draft} onChange={event => pr.setForm({ ...pr.form!, draft: event.target.checked })} />Draft
            </label>
            <button type="button" onClick={pr.draftWithAssistant} disabled={pr.busy} title="Ask the assistant to write the title and description from the commits (replaces the text above)" className={button}>Draft with assistant</button>
            <span className="flex-1" />
            <button type="button" onClick={pr.cancelCreate} disabled={pr.busy} className={button}>Cancel</button>
            <button type="submit" disabled={pr.busy || !pr.form.title.trim()} className={`${button} !border-brand/40 !bg-brand/20 !text-white`}>{pr.busy ? 'Working…' : model.createLabel}</button>
          </div>
        </form>
      )}
    </section>
  );
}

/** Paste an access token for a host with no command-line sign-in. It is stored in the system keyring and never shown again. */
function TokenField({ busy, label, onSave }: { busy: boolean; label: string; onSave: (token: string) => void }) {
  const [token, setToken] = useState('');
  return (
    <form className="mt-1 flex items-center gap-2" onSubmit={event => { event.preventDefault(); if (token.trim()) { onSave(token); setToken(''); } }}>
      <input type="password" aria-label={`${label} access token`} autoComplete="off" value={token} placeholder={`Paste a ${label} access token`} onChange={event => setToken(event.target.value)} className={`${field} max-w-xs`} />
      <button type="submit" disabled={busy || !token.trim()} className={button}>Save token</button>
    </form>
  );
}
