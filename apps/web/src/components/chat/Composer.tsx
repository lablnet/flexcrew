import { ArrowUp, File as FileIcon, Image as ImageIcon, Loader2, Mic, MicOff, Paperclip, Sparkles, Square, X } from 'lucide-react';
import { useCallback, useMemo, useRef, useState, type ClipboardEvent, type DragEvent, type KeyboardEvent } from 'react';
import { QueuedMessages, SlashCommandMenu, useAutosizeTextarea, type MessageQueueApi, type SlashCommandItem } from '@flexcrew/ui';
import type { AttachmentsApi } from '../../hooks/useAttachments.js';
import { useComposer } from '../../hooks/useComposer.js';
import { useDictation } from '../../hooks/useDictation.js';
import { formatBytes } from '../../lib/files.js';
import { matchSlashCommands } from '../../lib/slashCommands.js';
import type { SkillRecord } from '../../lib/types.js';

interface ComposerProps {
  processing: boolean;
  /** Why sending is unavailable (e.g. no model configured), shown as the placeholder. */
  blockedReason: string | null;
  attachments: AttachmentsApi;
  /** Enabled user skills for `@skill` autocomplete. */
  skills?: readonly SkillRecord[];
  /** Messages waiting for FlexCrew; attachments are upload ids. */
  queue: MessageQueueApi<string>;
  /** Sends or queues the draft with the attached files. False when it was not accepted. */
  onSend: (text: string) => boolean;
  /** Stops the current reply and sends the draft next, ahead of the queue. */
  onSendNow: (text: string) => boolean;
  onStop: () => void;
  /** Hands the draft to the running reply instead of queueing it. True when accepted. */
  onSteer?: (text: string) => Promise<boolean>;
}

/** The message box with slash command autocomplete, voice dictation, attachments, and queue support. */
export function Composer({ processing, blockedReason, attachments, skills = [], queue, onSend, onSendNow, onStop, onSteer }: ComposerProps) {
  const composer = useComposer<string>({
    onSend,
    queue: { sendNow: onSendNow, remove: queue.remove },
    disabled: blockedReason !== null || attachments.uploading,
    hasAttachments: attachments.readyIds.length > 0,
  });
  const picker = useRef<HTMLInputElement>(null);
  const [slashIndex, setSlashIndex] = useState(0);
  useAutosizeTextarea(composer.ref, composer.text, 240);

  const slashMatches = useMemo(() => matchSlashCommands(composer.text), [composer.text]);
  const showSlashMenu = slashMatches !== null;

  const skillQuery = useMemo(() => {
    const match = /(?:^|\s)@([a-z0-9-]*)$/i.exec(composer.text);
    return match ? match[1].toLowerCase() : null;
  }, [composer.text]);

  const skillMatches = useMemo(() => {
    if (skillQuery === null || skills.length === 0) return [];
    return skills.filter((s) => s.name.toLowerCase().includes(skillQuery)).slice(0, 6);
  }, [skillQuery, skills]);

  const insertSkill = (slug: string) => {
    composer.setText(composer.text.replace(/@[a-z0-9-]*$/i, `@${slug} `));
    composer.ref.current?.focus();
  };

  const appendDictation = useCallback((spoken: string) => {
    composer.setText(composer.text ? `${composer.text} ${spoken}` : spoken);
  }, [composer]);
  const dictation = useDictation(appendDictation);

  const selectSlash = useCallback((cmd: SlashCommandItem) => {
    const suffix = cmd.usage ? ' ' : '';
    composer.setText(`/${cmd.name}${suffix}`);
    setSlashIndex(0);
    composer.ref.current?.focus();
  }, [composer]);

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (showSlashMenu && slashMatches.length > 0) {
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        setSlashIndex((i) => (i + 1) % slashMatches.length);
        return;
      }
      if (event.key === 'ArrowUp') {
        event.preventDefault();
        setSlashIndex((i) => (i - 1 + slashMatches.length) % slashMatches.length);
        return;
      }
      if (event.key === 'Tab') {
        event.preventDefault();
        selectSlash(slashMatches[slashIndex] ?? slashMatches[0]);
        return;
      }
      if (event.key === 'Escape') {
        event.preventDefault();
        composer.setText('');
        return;
      }
    }
    composer.onKeyDown(event);
  };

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
      className="relative mx-auto flex w-full max-w-4xl flex-col gap-2 px-4 pb-4"
    >
      {showSlashMenu && (
        <SlashCommandMenu
          commands={slashMatches}
          selectedIndex={Math.min(slashIndex, Math.max(0, slashMatches.length - 1))}
          onSelect={selectSlash}
          onHover={setSlashIndex}
        />
      )}
      {!showSlashMenu && skillMatches.length > 0 && (
        <div className="absolute bottom-full left-0 right-0 z-20 mb-2 overflow-hidden rounded-xl border border-white/10 bg-surface-elevated shadow-xl">
          <div className="border-b border-white/[0.06] px-3 py-1.5 text-2xs font-semibold uppercase tracking-wide text-subtle">Skills</div>
          {skillMatches.map((s) => (
            <button key={s.id} type="button" onMouseDown={(e) => { e.preventDefault(); insertSkill(s.name); }}
              className="flex w-full cursor-pointer items-center gap-2.5 border-0 bg-transparent px-3 py-2 text-left text-xs hover:bg-white/[0.06]">
              <Sparkles className="h-3.5 w-3.5 shrink-0 text-brand-lighter" />
              <span className="font-mono font-medium text-white">@{s.name}</span>
              <span className="truncate text-subtle">{s.description}</span>
            </button>
          ))}
        </div>
      )}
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
          onChange={(event) => { composer.setText(event.target.value); setSlashIndex(0); }}
          onKeyDown={handleKeyDown}
          onPaste={onPaste}
          disabled={blockedReason !== null}
          placeholder={blockedReason ?? (queue.waiting ? composer.waitingPlaceholder : 'Message FlexCrew…  (/ for commands, @skill, Enter to send)')}
          aria-label="Message"
          className="max-h-60 min-h-6 flex-1 resize-none border-0 bg-transparent text-sm text-white outline-none placeholder:text-subtle-dim"
        />
        {dictation.supported && (
          <button
            type="button"
            onClick={dictation.toggle}
            aria-label={dictation.listening ? 'Stop dictation' : 'Start voice dictation'}
            title={dictation.listening ? 'Stop dictation' : 'Voice dictation'}
            className={`flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full border-0 transition ${dictation.listening ? 'bg-red-500/20 text-red-300' : 'bg-transparent text-subtle hover:text-white'}`}
          >
            {dictation.listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
          </button>
        )}
        {processing && onSteer && composer.text.trim() && attachments.readyIds.length === 0 && (
          <button type="button" onClick={() => void onSteer(composer.text.trim()).then((ok) => { if (ok) composer.setText(''); })}
            title="Add this message to the reply that is running now" className="shrink-0 cursor-pointer rounded-full border border-white/15 bg-transparent px-2.5 py-1 text-xs text-subtle-light hover:text-white">
            Add to this turn
          </button>
        )}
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
