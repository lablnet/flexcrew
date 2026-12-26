import { FolderPlus, ListTree } from 'lucide-react';
import { Button } from '@lablnet/ui';
import { AppDialog, InlineError } from '@flexcrew/ui';
import type { useChatOrganize } from '../../hooks/useChatOrganize.js';
import { organizeDialogCopy } from '../../lib/chatOrganize.js';

/** "Move to group…" and "Nest under a chat…" from the chat row menu. Markup only; see `useChatOrganize`. */
export function OrganizeChatDialog({ state }: { state: ReturnType<typeof useChatOrganize> }) {
  const dialog = state.dialog;
  const grouping = dialog?.kind === 'group';
  const copy = organizeDialogCopy(dialog?.kind ?? 'group', dialog?.chatTitle ?? '');
  return (
    <AppDialog
      open={dialog !== null}
      onOpenChange={open => { if (!open) state.close(); }}
      title={copy.title}
      description={dialog ? copy.description : undefined}
      icon={grouping ? FolderPlus : ListTree}
      size="sm"
      footer={
        <>
          <Button variant="outline" disabled={state.busy} onClick={state.close}>Cancel</Button>
          <Button variant="primary" disabled={state.busy || (!grouping && !state.text)} onClick={() => void state.submit()} className="whitespace-nowrap">
            {state.busy ? 'Saving…' : copy.action}
          </Button>
        </>
      }
    >
      {dialog && (
        <form onSubmit={event => { event.preventDefault(); void state.submit(); }} className="flex min-w-0 flex-col gap-2">
          {grouping && (
            <input
              autoFocus
              value={state.text}
              onChange={event => state.setText(event.target.value)}
              maxLength={60}
              aria-label="Group name"
              placeholder="Group name"
              className="w-full min-w-0 rounded-lg border border-white/10 bg-surface-input px-3 py-2 text-sm text-white outline-none focus:border-brand/50"
            />
          )}
          {dialog.choices.length > 0 ? (
            <ul aria-label={copy.listLabel} className="m-0 max-h-60 space-y-0.5 overflow-y-auto p-0">
              {dialog.choices.map(choice => (
                <li key={choice.value} className="list-none">
                  <button
                    type="button"
                    onClick={() => state.setText(choice.value)}
                    aria-pressed={state.text === choice.value}
                    title={choice.label}
                    className={`flex w-full min-w-0 cursor-pointer items-center rounded-lg border px-2.5 py-1.5 text-left text-xs transition ${
                      state.text === choice.value ? 'border-brand bg-brand/15 text-white' : 'border-transparent bg-transparent text-subtle-light hover:bg-white/[0.05] hover:text-white'
                    }`}
                  >
                    <span className="min-w-0 truncate">{choice.label}</span>
                    {dialog.current === choice.value && <span className="ml-auto shrink-0 pl-2 text-2xs text-subtle">now</span>}
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            copy.empty && <p className="m-0 text-xs text-subtle">{copy.empty}</p>
          )}
          {state.error && <InlineError message={state.error} />}
        </form>
      )}
    </AppDialog>
  );
}
