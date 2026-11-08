import { ExternalLink, GitPullRequest } from 'lucide-react';
import { usePullRequest } from '../../hooks/usePullRequest.js';
import { describePullRequest, type Tone } from '../../lib/pullRequest.js';

const TONE: Record<Tone, string> = { good: 'text-emerald-300', warn: 'text-amber-300', bad: 'text-red-300', neutral: 'text-subtle-light' };
const input = 'min-w-0 rounded-lg border border-white/10 bg-surface-input px-2 py-1 text-2xs text-white outline-none focus:border-brand';

/** Where the branch's pull request stands on GitHub (read-only; needs a token in Settings → Preferences). */
export function PullRequestBar({ workspaceId }: { workspaceId: string }) {
  const pr = usePullRequest(workspaceId);
  const summary = pr.pull ? describePullRequest(pr.pull) : null;
  return (
    <div className="space-y-1.5 rounded-lg border border-white/10 bg-white/[0.02] p-2">
      <form className="flex flex-wrap items-center gap-1.5" onSubmit={(e) => { e.preventDefault(); void pr.check(); }}>
        <GitPullRequest className="h-3.5 w-3.5 shrink-0 text-subtle" aria-hidden="true" />
        <input aria-label="Repository" placeholder="owner/repo" value={pr.repo} onChange={(e) => pr.setRepo(e.target.value)} className={`${input} w-32`} />
        <input aria-label="Branch" placeholder="branch" value={pr.branch} onChange={(e) => pr.setBranch(e.target.value)} className={`${input} w-32`} />
        <button type="submit" disabled={pr.busy} className="cursor-pointer rounded-md border border-white/10 bg-white/5 px-2 py-1 text-2xs text-white hover:bg-white/10 disabled:opacity-40">{pr.busy ? 'Checking…' : 'Check PR'}</button>
      </form>
      {pr.error && <p className="m-0 text-2xs text-red-300">{pr.error}</p>}
      {pr.pull === null && <p className="m-0 text-2xs text-subtle">No pull request from that branch yet.</p>}
      {pr.pull && summary && (
        <p className="m-0 flex flex-wrap items-center gap-x-2 text-2xs">
          <a href={pr.pull.url} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 text-white hover:underline">#{pr.pull.number} {pr.pull.title}<ExternalLink className="h-3 w-3" /></a>
          <span className={TONE[summary.tone]} role="status">{summary.text}</span>
        </p>
      )}
    </div>
  );
}
