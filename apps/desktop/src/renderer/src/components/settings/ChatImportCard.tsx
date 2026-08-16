import { Download, FileUp, MessageSquare } from 'lucide-react';
import { Button } from '@lablnet/ui';
import { useChatImport } from '../../hooks/useChatImport.js';
import { EXPORT_STEPS, SOURCE_LABELS } from '../../lib/chatImportView.js';

interface ChatImportCardProps {
  /** An agent turn is running; importing then would compete with it, so it waits. */
  disabled?: boolean;
  onImported: () => Promise<void> | void;
  onOpenChat: (name: string) => void;
}

/**
 * Settings → Chat history → Import from ChatGPT or Claude. Purely presentational; the flow and
 * IPC live in `useChatImport`, copy in `lib/chatImportView.ts`.
 */
export function ChatImportCard({ disabled, onImported, onOpenChat }: ChatImportCardProps) {
  const flow = useChatImport({ onImported, onOpenChat });

  return (
    <section aria-label="Import chats" className="rounded-2xl border border-white/[0.08] bg-surface-card/40 p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="m-0 flex items-center gap-2 text-sm font-semibold text-white"><Download className="h-4 w-4 text-brand-lighter" />Import from ChatGPT or Claude</h3>
          <p className="mb-0 mt-1 text-xs leading-relaxed text-muted-foreground">
            Bring your old conversations into Chat so you can read, search and continue them here. The file stays on this computer.
          </p>
        </div>
        <Button variant="secondary" size="sm" disabled={disabled || flow.busy} onClick={() => void flow.choose()}>
          <FileUp className="mr-1.5 h-3.5 w-3.5" />
          {flow.phase === 'reading' ? 'Reading export…' : 'Choose export file…'}
        </Button>
      </div>

      {flow.showSteps && (
        <div className="grid gap-3 sm:grid-cols-2">
          {EXPORT_STEPS.map((entry) => (
            <div key={entry.source} className="rounded-xl border border-white/[0.06] bg-surface-input px-4 py-3 text-xs text-subtle">
              <p className="m-0 mb-1.5 font-medium text-white">Get your {SOURCE_LABELS[entry.source]} export</p>
              <ol className="m-0 space-y-1 pl-4">{entry.steps.map((step) => <li key={step}>{step}</li>)}</ol>
            </div>
          ))}
          <p className="m-0 text-xs text-subtle sm:col-span-2">Then choose the .zip you downloaded here (or the conversations.json inside it).</p>
        </div>
      )}

      {disabled && <p role="status" className="m-0 text-xs text-amber-300">Importing is available when the current task finishes.</p>}
      {flow.error && <p role="alert" className="m-0 text-sm text-rose-300">{flow.error}</p>}

      {flow.preview && (
        <div className="space-y-3 rounded-xl border border-brand/25 bg-brand/[0.06] p-4" aria-label="Import preview">
          <p className="m-0 text-xs text-subtle">{flow.preview.fileName}</p>
          {flow.summary.map((line) => <p key={line} className="m-0 text-sm text-white">{line}</p>)}
          {!!flow.preview.sampleTitles.length && (
            <ul className="m-0 list-none space-y-1 p-0 text-xs text-subtle-light">
              {flow.preview.sampleTitles.map((title, index) => <li key={index} className="flex items-center gap-2"><MessageSquare className="h-3 w-3 shrink-0" />{title}</li>)}
            </ul>
          )}
          {flow.preview.notes.map((note) => <p key={note} className="m-0 text-xs text-muted-foreground">{note}</p>)}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" size="sm" disabled={flow.busy} onClick={flow.cancel}>Cancel</Button>
            <Button variant="primary" size="sm" disabled={disabled || flow.busy || !flow.canImport} onClick={() => void flow.confirm()}>
              {flow.phase === 'importing' ? 'Importing…' : 'Import chats'}
            </Button>
          </div>
        </div>
      )}

      {flow.resultText && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-500/25 bg-emerald-500/[0.07] px-4 py-2.5 text-sm text-white">
          <span>{flow.resultText}</span>
          {flow.canOpenNewest && <Button variant="secondary" size="sm" onClick={flow.openNewest}>Open the newest chat</Button>}
        </div>
      )}
    </section>
  );
}
