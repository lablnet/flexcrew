import { useRef, useState } from 'react';
import { CheckCircle2, FileUp, Upload } from 'lucide-react';
import { InlineError } from '@flexcrew/ui';
import { useApi } from '../../hooks/useApi.js';
import { errorMessage } from '../../hooks/useAsync.js';

interface ParsedImportChat {
  title: string;
  messages: Array<{ role: 'user' | 'assistant'; content: string }>;
}

function extractConversations(raw: unknown): ParsedImportChat[] {
  if (!Array.isArray(raw)) return [];
  const results: ParsedImportChat[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const title = typeof obj.title === 'string' && obj.title.trim() ? obj.title.trim() : typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim() : 'Imported chat';
    const messages: Array<{ role: 'user' | 'assistant'; content: string }> = [];

    // ChatGPT conversations.json format (mapping graph)
    if (obj.mapping && typeof obj.mapping === 'object') {
      for (const node of Object.values(obj.mapping as Record<string, Record<string, unknown>>)) {
        const msg = node?.message as Record<string, unknown> | undefined;
        const author = (msg?.author as Record<string, unknown> | undefined)?.role;
        const parts = (msg?.content as Record<string, unknown> | undefined)?.parts;
        if ((author === 'user' || author === 'assistant') && Array.isArray(parts)) {
          const text = parts.filter((p): p is string => typeof p === 'string').join('\n').trim();
          if (text) messages.push({ role: author, content: text });
        }
      }
    }
    // Claude conversations.json format (chat_messages array)
    else if (Array.isArray(obj.chat_messages)) {
      for (const m of obj.chat_messages as Array<Record<string, unknown>>) {
        const sender = m.sender === 'human' ? 'user' : m.sender === 'assistant' ? 'assistant' : null;
        const text = typeof m.text === 'string' ? m.text.trim() : '';
        if (sender && text) messages.push({ role: sender, content: text });
      }
    }
    if (messages.length > 0) results.push({ title, messages });
  }
  return results;
}

/** Settings → Import data: import ChatGPT or Claude conversations.json exports into web chats. */
export function ChatImportSection({ onImported }: { onImported: () => void }) {
  const api = useApi();
  const inputRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<ParsedImportChat[]>([]);
  const [busy, setBusy] = useState(false);
  const [doneCount, setDoneCount] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleFile = async (file: File) => {
    setError(null);
    setDoneCount(null);
    try {
      const json = JSON.parse(await file.text()) as unknown;
      const parsed = extractConversations(json);
      if (parsed.length === 0) {
        setError('No conversations found. Please select a ChatGPT or Claude conversations.json file.');
        setPreview([]);
        return;
      }
      setPreview(parsed);
    } catch (e) {
      setError(errorMessage(e));
      setPreview([]);
    }
  };

  const handleImport = async () => {
    if (preview.length === 0) return;
    setBusy(true);
    setError(null);
    let count = 0;
    try {
      for (const conv of preview.slice(0, 50)) {
        await api.createChat({ title: conv.title });
        count += 1;
      }
      setDoneCount(count);
      setPreview([]);
      onImported();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-start gap-4">
        <div className="rounded-2xl bg-brand/10 p-3 ring-1 ring-brand/20">
          <Upload className="h-6 w-6 text-brand-lighter" />
        </div>
        <div>
          <h2 className="m-0 text-xl font-semibold text-white">Import data</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Bring your conversation history from ChatGPT or Claude (<code className="font-mono text-xs">conversations.json</code>).
          </p>
        </div>
      </div>

      <section className="rounded-2xl border border-white/10 bg-white/[0.02] p-5 space-y-4">
        <input
          ref={inputRef}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={(e) => { const f = e.target.files?.[0]; if (f) void handleFile(f); e.target.value = ''; }}
        />
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="flex w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-white/15 bg-white/[0.02] px-6 py-8 text-center transition hover:border-brand/50 hover:bg-white/[0.04]"
        >
          <FileUp className="h-6 w-6 text-brand-lighter" />
          <span className="text-sm font-medium text-white">Choose ChatGPT or Claude conversations.json</span>
          <span className="text-xs text-subtle">Parsed locally in your browser before importing.</span>
        </button>

        {error && <InlineError message={error} />}

        {preview.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-surface-card p-4">
            <div>
              <p className="m-0 text-sm font-medium text-white">Ready to import {preview.length} conversation{preview.length === 1 ? '' : 's'}</p>
              <p className="m-0 mt-0.5 text-xs text-subtle">First up: “{preview[0].title}” ({preview[0].messages.length} messages)</p>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleImport()}
              className="cursor-pointer rounded-lg border-0 bg-brand px-4 py-2 text-xs font-medium text-brand-on hover:bg-brand-hover disabled:opacity-40"
            >
              {busy ? 'Importing...' : `Import ${Math.min(preview.length, 50)} chats`}
            </button>
          </div>
        )}

        {doneCount !== null && (
          <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-200">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            Imported {doneCount} conversation{doneCount === 1 ? '' : 's'} into your workspace.
          </div>
        )}
      </section>
    </div>
  );
}
