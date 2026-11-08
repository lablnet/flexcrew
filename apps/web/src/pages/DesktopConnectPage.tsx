import { useLocation } from 'react-router-dom';
import { InlineError } from '@flexcrew/ui';
import { useDesktopConnect } from '../hooks/useDesktopConnect.js';

/** Shown when the desktop app opens the browser to sign in: one button, then back to the app. */
export function DesktopConnectPage({ email }: { email?: string | null }) {
  const { search } = useLocation();
  const connect = useDesktopConnect(search);
  return (
    <main className="flex min-h-full items-center justify-center bg-surface-canvas p-6">
      <div className="w-full max-w-sm space-y-4 rounded-2xl border border-white/10 bg-white/[0.03] p-6 text-center">
        <h1 className="m-0 text-lg font-semibold text-white">Connect FlexCrew Desktop</h1>
        {!connect.valid ? (
          <p className="m-0 text-sm text-subtle">This link is not valid. Go back to the desktop app and choose Continue in browser again.</p>
        ) : connect.status === 'done' ? (
          <p className="m-0 text-sm text-subtle">You can return to the FlexCrew app now. You can close this tab.</p>
        ) : connect.status === 'cancelled' ? (
          <p className="m-0 text-sm text-subtle">Nothing was connected. You can close this tab.</p>
        ) : (
          <>
            <p className="m-0 text-sm text-subtle">Let the desktop app use your account{email ? <> <span className="text-white">{email}</span></> : null}. It can sync the chats you choose; it cannot see your provider keys.</p>
            {connect.error && <InlineError message={connect.error} />}
            <div className="flex flex-col gap-2">
              <button type="button" disabled={connect.status === 'working'} onClick={() => void connect.approve()}
                className="cursor-pointer rounded-md border-0 bg-brand px-3 py-2 text-sm font-medium text-brand-on hover:bg-brand-hover disabled:opacity-50">
                {connect.status === 'working' ? 'Connecting…' : 'Continue to FlexCrew Desktop'}
              </button>
              <button type="button" onClick={connect.cancel} className="cursor-pointer rounded-md border border-white/10 bg-transparent px-3 py-2 text-sm text-subtle-light hover:text-white">Cancel</button>
            </div>
          </>
        )}
      </div>
    </main>
  );
}
