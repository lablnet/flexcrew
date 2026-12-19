import { GitPullRequest } from 'lucide-react';
import { Button } from '@lablnet/ui';
import { AppDialog, InlineError } from '@flexcrew/ui';
import type { LinkPullRequestState } from '../../hooks/useLinkPullRequest.js';

/** Link a pull request of the chat's repository to the chat, by its address or number. */
export function LinkPullRequestDialog({ state }: { state: LinkPullRequestState }) {
  return (
    <AppDialog
      open={state.target !== null}
      onOpenChange={open => { if (!open) state.close(); }}
      title="Link a pull request"
      description="Paste the address of a pull request of this chat's repository, or its number. The chat lists it and the assistant can read its checks and review."
      icon={GitPullRequest}
      size="sm"
      footer={
        <>
          <Button variant="outline" disabled={state.busy} onClick={state.close}>Cancel</Button>
          <Button variant="primary" disabled={!state.canSubmit} onClick={() => void state.submit()} className="whitespace-nowrap">
            {state.busy ? 'Linking…' : 'Link'}
          </Button>
        </>
      }
    >
      <form onSubmit={event => { event.preventDefault(); void state.submit(); }} className="flex min-w-0 flex-col gap-2">
        <input
          autoFocus
          value={state.text}
          onChange={event => state.setText(event.target.value)}
          maxLength={600}
          aria-label="Pull request address or number"
          placeholder="https://github.com/owner/repo/pull/12 or #12"
          className="w-full min-w-0 rounded-lg border border-white/10 bg-surface-input px-3 py-2 text-sm text-white outline-none focus:border-brand/50"
        />
        {state.error && <InlineError message={state.error} />}
      </form>
    </AppDialog>
  );
}
