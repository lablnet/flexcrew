import { useState } from 'react';
import { Cloud, CloudOff } from 'lucide-react';
import { useChatSync } from '../../hooks/useChatSync.js';
import { RESYNC_OPTIONS, enableCopy, needsResync, syncHealthy, syncLabel, syncRecovery } from '../../lib/chatSyncView.js';

const BUTTON = 'cursor-pointer rounded-md border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-xs text-subtle-light hover:text-white';

/**
 * "Sync with cloud" for one chat, shown only while signed in and only for chats that may sync. Presentational:
 * rules and wording are in `lib/chatSyncView.ts`, state in `useChatSync`.
 */
export function ChatSyncControl({ sessionName }: { sessionName: string }) {
  const sync = useChatSync(sessionName);
  const [open, setOpen] = useState(false);
  const { info } = sync;
  if (!info || !info.canChoose) return null;
  const inCloud = info.place === 'cloud';
  const recovery = syncRecovery(info);
  const Icon = inCloud ? Cloud : CloudOff;

  return (
    <div className="relative">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-label={`Cloud sync: ${syncLabel(info)}`} title={syncLabel(info)}
        className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border-0 bg-transparent px-2 py-1.5 text-xs font-medium transition hover:bg-white/[0.06] ${inCloud ? (syncHealthy(info) ? 'text-brand-lighter' : 'text-amber-300') : 'text-subtle'}`}>
        <Icon className="h-4 w-4 shrink-0" />
        <span className="chat-header-wide whitespace-nowrap">{inCloud ? 'Cloud' : 'Device'}</span>
      </button>
      {open && (
        <div role="dialog" aria-label="Cloud sync" className="absolute right-0 top-full z-30 mt-1 w-72 space-y-3 rounded-xl border border-white/10 bg-surface-sidebar p-4 text-xs text-subtle-light shadow-2xl">
          <p className="m-0 font-medium text-white">{syncLabel(info)}</p>
          {sync.confirming ? (
            <>
              <p className="m-0">{enableCopy(sync.confirming.messageCount)}</p>
              <div className="flex gap-2">
                <button type="button" className={`${BUTTON} bg-brand text-brand-on`} onClick={() => void sync.enable()}>Sync with cloud</button>
                <button type="button" className={BUTTON} onClick={sync.cancelEnable}>Cancel</button>
              </div>
            </>
          ) : inCloud ? (
            <>
              <p className="m-0">The words of this chat are saved to your account. Files, images and tool output stay on this computer.</p>
              {needsResync(info) && (
                <div className="space-y-2">
                  <p className="m-0">You changed this chat here after it was saved, so it no longer matches the cloud copy. Nothing is syncing until you choose.</p>
                  {RESYNC_OPTIONS.map((o) => (
                    <div key={o.mode}>
                      <button type="button" className={BUTTON} onClick={() => void sync.resync(o.mode)}>{o.label}</button>
                      <p className="m-0 mt-1 text-subtle">{o.hint}</p>
                    </div>
                  ))}
                </div>
              )}
              {recovery && <button type="button" className={BUTTON} onClick={() => void sync.recover(recovery.kind)}>{recovery.label}</button>}
              <div className="flex flex-col gap-2">
                <button type="button" className={BUTTON} onClick={() => void sync.disable(false)}>Keep on this device only</button>
                <button type="button" className={BUTTON} onClick={() => void sync.disable(true)}>Keep on this device and delete the cloud copy</button>
              </div>
            </>
          ) : (
            <>
              <p className="m-0">This chat stays on this computer. Turn on sync to read it in your account on other devices.</p>
              <button type="button" className={`${BUTTON} bg-brand text-brand-on`} onClick={() => void sync.askEnable()}>Sync with cloud…</button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
