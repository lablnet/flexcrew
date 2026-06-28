import { Chrome, ExternalLink, Plug, RefreshCw, Trash2 } from 'lucide-react';
import type {
  BrowserBackendMode,
  ChromeBridgeStatus,
} from '@flexcrew/core/types/browserProfiles.js';

interface ChromeBridgeCardProps {
  backendMode: BrowserBackendMode;
  status: ChromeBridgeStatus | null;
  extensionIdInput: string;
  busyAction: string | null;
  onExtensionIdChange: (value: string) => void;
  onSelectBackend: (mode: BrowserBackendMode) => void;
  onInstallHost: () => void;
  onUninstallHost: () => void;
  onRefreshTabs: () => void;
  onFocusTab: (tabId: number) => void;
}

/** Presentational card for switching Embedded vs. Connected Chrome and managing the Native Messaging bridge. */
export function ChromeBridgeCard({
  backendMode,
  status,
  extensionIdInput,
  busyAction,
  onExtensionIdChange,
  onSelectBackend,
  onInstallHost,
  onUninstallHost,
  onRefreshTabs,
  onFocusTab,
}: ChromeBridgeCardProps) {
  const connected = Boolean(status?.connected);

  return (
    <section className="rounded-xl border border-white/10 bg-surface-card p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="m-0 flex items-center gap-2 text-sm font-semibold text-white">
            <Chrome className="h-4 w-4 text-brand-light" />
            Browser Engine & Connected Chrome Bridge
          </h3>
          <p className="mt-1 mb-0 text-xs text-subtle">
            Use FlexCrew’s built-in browser for side-by-side workflows, or bridge directly to your real Chrome/Arc/Brave/Edge tabs with all existing logins.
          </p>
        </div>
        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${
            connected
              ? 'bg-emerald-500/15 text-emerald-300'
              : 'bg-white/[0.06] text-subtle-light'
          }`}
        >
          <span className={`h-2 w-2 rounded-full ${connected ? 'bg-emerald-400' : 'bg-subtle-dim'}`} />
          {connected ? 'Chrome connected' : 'Chrome disconnected'}
        </span>
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <button
          type="button"
          onClick={() => onSelectBackend('embedded')}
          disabled={busyAction !== null}
          className={`cursor-pointer rounded-lg border p-3 text-left transition ${
            backendMode === 'embedded'
              ? 'border-brand/60 bg-brand/15 text-white'
              : 'border-white/10 bg-surface-input text-subtle-light hover:border-white/20'
          }`}
        >
          <div className="text-xs font-semibold text-white">Embedded Browser</div>
          <div className="mt-0.5 text-xs text-subtle">
            Built-in split-pane browser with persistent profiles, bookmarks, and template recording.
          </div>
        </button>

        <button
          type="button"
          onClick={() => onSelectBackend('chrome-extension')}
          disabled={busyAction !== null}
          className={`cursor-pointer rounded-lg border p-3 text-left transition ${
            backendMode === 'chrome-extension'
              ? 'border-brand/60 bg-brand/15 text-white'
              : 'border-white/10 bg-surface-input text-subtle-light hover:border-white/20'
          }`}
        >
          <div className="text-xs font-semibold text-white">Connected Chrome (Extension)</div>
          <div className="mt-0.5 text-xs text-subtle">
            Runs actions inside your real Chromium tabs via Native Messaging — inherits SSO & passkeys without copying cookies.
          </div>
        </button>
      </div>

      <div className="rounded-lg border border-white/[0.08] bg-surface-input p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-medium text-white">Native Messaging Host Setup</span>
          {status?.nativeHostInstalled && (
            <span className="text-xs text-emerald-300">
              Installed for {status.installedBrowsers.join(', ')}
            </span>
          )}
        </div>

        <ol className="m-0 list-decimal pl-4 text-xs text-subtle space-y-1">
          <li>
            Open <code className="text-white">chrome://extensions</code>, enable Developer mode, and load unpacked folder:{' '}
            <code className="break-all text-subtle-light">{status?.extensionDir || 'native/chrome-extension'}</code>
          </li>
          <li>Paste the 32-character Extension ID below and click Install Native Host.</li>
        </ol>

        <div className="flex flex-wrap items-center gap-2">
          <input
            aria-label="Chrome Extension ID"
            value={extensionIdInput}
            onChange={(e) => onExtensionIdChange(e.target.value)}
            placeholder="Paste 32-character Chrome Extension ID"
            className="min-w-0 flex-1 rounded-lg border border-white/10 bg-surface-canvas px-3 py-1.5 text-xs text-white outline-none placeholder:text-subtle-dim focus:border-brand/60"
          />
          <button
            type="button"
            disabled={busyAction !== null || !extensionIdInput.trim()}
            onClick={onInstallHost}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border-0 bg-brand px-3 py-1.5 text-xs font-medium text-brand-on disabled:opacity-40"
          >
            <Plug className="h-3.5 w-3.5" />
            {busyAction === 'install-host' ? 'Installing…' : 'Install Native Host'}
          </button>
          {status?.nativeHostInstalled && (
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={onUninstallHost}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-white/10 bg-transparent px-2.5 py-1.5 text-xs text-subtle-light hover:text-white disabled:opacity-40"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Uninstall
            </button>
          )}
        </div>
      </div>

      {connected && (
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-white">
              Open Chrome Tabs ({status?.tabs.length ?? 0})
            </span>
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={onRefreshTabs}
              className="inline-flex cursor-pointer items-center gap-1 rounded border-0 bg-transparent px-2 py-1 text-xs text-subtle-light hover:text-white"
            >
              <RefreshCw className="h-3 w-3" />
              Refresh
            </button>
          </div>
          <div className="max-h-40 overflow-y-auto divide-y divide-white/[0.06] rounded-lg border border-white/[0.08] bg-surface-input">
            {(status?.tabs ?? []).map((tab) => (
              <div key={tab.id} className="flex items-center justify-between gap-2 px-3 py-2 text-xs">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-white">
                    {tab.title || tab.url || 'Untitled tab'}
                    {tab.inFlexCrewGroup && (
                      <span className="ml-1.5 rounded bg-brand/20 px-1.5 py-0.5 text-[10px] text-brand-lightest">
                        FlexCrew
                      </span>
                    )}
                  </div>
                  <div className="truncate text-[11px] text-subtle-dim">{tab.url}</div>
                </div>
                <button
                  type="button"
                  onClick={() => onFocusTab(tab.id)}
                  disabled={busyAction !== null}
                  className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded border border-white/10 bg-transparent px-2 py-1 text-[11px] text-subtle-light hover:text-white disabled:opacity-40"
                >
                  <ExternalLink className="h-3 w-3" />
                  Focus
                </button>
              </div>
            ))}
            {(status?.tabs.length ?? 0) === 0 && (
              <p className="m-0 px-3 py-2 text-xs text-subtle-dim">No open Chrome tabs reported.</p>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
