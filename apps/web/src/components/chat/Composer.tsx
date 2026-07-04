import { ArrowUp, File as FileIcon, Image as ImageIcon, Loader2, Paperclip, Square, X } from 'lucide-react';
import { useRef, type ClipboardEvent, type DragEvent } from 'react';
import { QueuedMessages, useAutosizeTextarea, type MessageQueueApi } from '@flexcrew/ui';
import type { AttachmentsApi } from '../../hooks/useAttachments.js';
import { useComposer } from '../../hooks/useComposer.js';
import { formatBytes } from '../../lib/files.js';

interface ComposerProps {
  processing: boolean;
  /** Why sending is unavailable (e.g. no model configured), shown as the placeholder. */
  blockedReason: string | null;
  attachments: AttachmentsApi;
  /** Messages waiting for FlexCrew; attachments are upload ids. */
  queue: MessageQueueApi<string>;
  /** Sends or queues the draft with the attached files. False when it was not accepted. */
  onSend: (text: string) => boolean;
  /** Stops the current reply and sends the draft next, ahead of the queue. */
  onSendNow: (text: string) => boolean;
  onStop: () => void;
}

/** The message box. All input behaviour lives in `useComposer` and `useAttachments`. */
export function Composer({ processing, blockedReason, attachments, queue, onSend, onSendNow, onStop }: ComposerProps) {
  const composer = useComposer<string>({
    onSend,
    queue: { sendNow: onSendNow, remove: queue.remove },
    disabled: blockedReason !== null || attachments.uploading,
    hasAttachments: attachments.readyIds.length > 0,
  });
  const picker = useRef<HTMLInputElement>(null);
  useAutosizeTextarea(composer.ref, composer.text, 240);

  const onPaste = (event: ClipboardEvent) => {
    const files = [...event.clipboardData.files];
    if (files.length) { event.preventDefault(); void attachments.add(files); }
  };
  const onDrop = (event: DragEvent) => {
    if (!event.dataTransfer.files.length) return;
    event.preventDefault();
    void attachments.add([...event.dataTransfer.files]);
  };

  return (
    <form
      onSubmit={(event) => { event.preventDefault(); composer.submit(); }}
      onDrop={onDrop}
      onDragOver={(event) => event.preventDefault()}
      className="mx-auto flex w-full max-w-4xl flex-col gap-2 px-4 pb-4"
    >
      <QueuedMessages queue={queue} onEdit={composer.editQueued} />
      {(attachments.items.length > 0 || attachments.notice) && (
        <div className="flex flex-wrap items-center gap-2">
          {attachments.items.map((item) => (
            <span key={item.key} title={item.error} className={`inline-flex max-w-[220px] items-center gap-1.5 rounded-lg border px-2 py-1 text-xs ${item.status === 'error' ? 'border-red-500/40 text-red-300' : 'border-white/10 text-subtle-light'}`}>
              {item.status === 'uploading' ? <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" /> : item.kind === 'image' ? <ImageIcon className="h-3.5 w-3.5 shrink-0" /> : <FileIcon className="h-3.5 w-3.5 shrink-0" />}
              <span className="truncate">{item.name}</span>
              <span className="shrink-0 text-3xs text-subtle-dim">{item.status === 'error' ? 'failed' : formatBytes(item.size)}</span>
              <button type="button" aria-label={`Remove ${item.name}`} onClick={() => attachments.remove(item.key)} className="cursor-pointer border-0 bg-transparent p-0 text-subtle hover:text-white"><X className="h-3 w-3" /></button>
            </span>
          ))}
          {attachments.notice && <span role="status" className="text-xs text-amber-300">{attachments.notice}</span>}
        </div>
      )}
      <div className="flex min-w-0 items-end gap-2 rounded-2xl border border-white/10 bg-surface-input px-3 py-2 focus-within:border-brand">
        <input ref={picker} type="file" multiple hidden aria-label="Attach files" onChange={(event) => { void attachments.add([...(event.target.files ?? [])]); event.target.value = ''; }} />
        <button type="button" aria-label="Attach files" title="Attach images or text files" onClick={() => picker.current?.click()} disabled={blockedReason !== null}
          className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent text-subtle hover:text-white disabled:opacity-40">
          <Paperclip className="h-4 w-4" />
        </button>
        <textarea
          ref={composer.ref}
          rows={1}
          value={composer.text}
          onChange={(event) => composer.setText(event.target.value)}
          onKeyDown={composer.onKeyDown}
          onPaste={onPaste}
          disabled={blockedReason !== null}
          placeholder={blockedReason ?? (queue.waiting ? composer.waitingPlaceholder : 'Message FlexCrew…  (Enter to send, Shift+Enter for a new line)')}
          aria-label="Message"
          className="max-h-60 min-h-6 flex-1 resize-none border-0 bg-transparent text-sm text-white outline-none placeholder:text-subtle-dim"
        />
        {processing && (
          <button type="button" onClick={onStop} aria-label="Stop" title={queue.items.length > 0 ? 'Stop (queued messages wait until you resume)' : 'Stop'} className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full border-0 bg-white/15 text-white hover:bg-white/25">
            <Square className="h-3.5 w-3.5 fill-current" />
          </button>
        )}
        <button type="submit" disabled={!composer.canSend} aria-label={queue.waiting ? 'Add to queue' : 'Send'} title={queue.waiting ? composer.queueHint : 'Send'} className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full border-0 bg-brand text-brand-on transition hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-40">
          <ArrowUp className="h-4 w-4" />
        </button>
      </div>
    </form>
  );
}
