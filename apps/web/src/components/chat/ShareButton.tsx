import { useState } from 'react';
import { Link2 } from 'lucide-react';
import { useShareLink } from '../../hooks/useShareLink.js';

/** Header button with a small panel to create, copy or turn off the read-only link of this chat. */
export function ShareButton({ chatId }: { chatId: string }) {
  const share = useShareLink(chatId);
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    if (!share.url) return;
    await navigator.clipboard.writeText(share.url);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="relative">
      <button type="button" onClick={() => setOpen((v) => !v)} title="Share a read-only link" aria-label="Share chat"
        className={`inline-flex cursor-pointer items-center gap-1 rounded-md border px-2 py-1 text-xs transition ${share.url ? 'border-brand/40 bg-brand/15 text-white' : 'border-white/10 bg-white/[0.04] text-subtle-light hover:bg-white/[0.08] hover:text-white'}`}>
        <Link2 className="h-3.5 w-3.5" />
        <span className="hidden sm:inline">Share</span>
      </button>
      {open && (
        <div className="absolute right-0 top-full z-20 mt-2 w-80 space-y-2 rounded-xl border border-white/10 bg-surface-panel p-3 text-xs text-subtle-light shadow-xl">
          {share.url ? (
            <>
              <p className="m-0">Anyone with this link can read this conversation (messages only, no files or tool output). Later messages appear too.</p>
              <input readOnly value={share.url} onFocus={(e) => e.currentTarget.select()} aria-label="Share link" className="w-full rounded-md border border-white/10 bg-surface-input px-2 py-1.5 text-white" />
              <div className="flex gap-2">
                <button type="button" onClick={() => void copy()} className="cursor-pointer rounded-md border-0 bg-brand px-3 py-1.5 text-brand-on">{copied ? 'Copied' : 'Copy link'}</button>
                <button type="button" disabled={share.busy} onClick={() => void share.disable()} className="cursor-pointer rounded-md border border-white/10 bg-transparent px-3 py-1.5 text-subtle-light hover:text-white disabled:opacity-40">Turn off link</button>
              </div>
            </>
          ) : (
            <>
              <p className="m-0">Create a link that lets anyone read this conversation. You can turn it off at any time.</p>
              <button type="button" disabled={share.busy} onClick={() => void share.enable()} className="cursor-pointer rounded-md border-0 bg-brand px-3 py-1.5 text-brand-on disabled:opacity-40">Create link</button>
            </>
          )}
          {share.error && <p className="m-0 text-red-300">{share.error}</p>}
        </div>
      )}
    </div>
  );
}
