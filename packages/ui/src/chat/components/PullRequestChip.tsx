import type { ReactNode } from 'react';
import { GitMerge, GitPullRequest, GitPullRequestClosed, GitPullRequestDraft } from 'lucide-react';
import { cn } from '@lablnet/ui';
import type { PullRequestChipModel } from '../lib/pullRequestLinks.js';

const ICONS = {
  open: { Icon: GitPullRequest, color: 'text-emerald-400' },
  draft: { Icon: GitPullRequestDraft, color: 'text-subtle' },
  merged: { Icon: GitMerge, color: 'text-purple-400' },
  closed: { Icon: GitPullRequestClosed, color: 'text-red-400' },
} as const;

/**
 * A pull request link drawn as a chip. `children` is the link's own text when the author wrote one
 * (`[the login change](…)`); otherwise the chip shows the name and title.
 */
export function PullRequestChip({ chip, children }: { chip: PullRequestChipModel; children?: ReactNode }) {
  const { Icon, color } = chip.state ? ICONS[chip.state] : { Icon: GitPullRequest, color: 'text-subtle' };
  return (
    <a
      href={chip.href}
      target="_blank"
      rel="noreferrer"
      title={chip.label}
      aria-label={chip.label}
      data-pull-request-chip={chip.name}
      className="mx-0.5 inline-flex max-w-full items-center gap-1 rounded-md border border-white/[0.08] bg-white/[0.04] px-1.5 py-0.5 align-middle text-xs text-white/90 no-underline hover:bg-white/[0.08]"
    >
      <Icon aria-hidden="true" className={cn('h-3.5 w-3.5 shrink-0', color)} />
      {children ?? (
        <>
          <span className="shrink-0 font-medium">{chip.name}</span>
          {chip.title && <span className="min-w-0 truncate text-subtle">· {chip.title}</span>}
        </>
      )}
    </a>
  );
}
