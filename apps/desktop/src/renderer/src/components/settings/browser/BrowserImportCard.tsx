import { Download, FileUp } from 'lucide-react';
import type {
  BrowserImportResult,
  BrowserProfile,
  DetectedBrowserProfile,
} from '@flexcrew/core/types/browserProfiles.js';
import type { BrowserImportDraft } from '../../../hooks/useBrowserImportSettings.js';

interface BrowserImportCardProps {
  detectedBrowsers: DetectedBrowserProfile[];
  selectedSource: DetectedBrowserProfile | null;
  persistentProfiles: BrowserProfile[];
  draft: BrowserImportDraft;
  result: BrowserImportResult | null;
  busyAction: string | null;
  onChangeDraft: (updater: (prev: BrowserImportDraft) => BrowserImportDraft) => void;
  onRunImport: () => void;
  onRunFileImport: (kind: 'bookmarks-html' | 'cookies-file') => void;
}

/** Presentational card for importing bookmarks, history, and cookies from Chrome, Arc, Brave, Edge, Firefox, Safari, or files. */
export function BrowserImportCard({
  detectedBrowsers,
  selectedSource,
  persistentProfiles,
  draft,
  result,
  busyAction,
  onChangeDraft,
  onRunImport,
  onRunFileImport,
}: BrowserImportCardProps) {
  return (
    <section className="rounded-xl border border-white/10 bg-surface-card p-5 space-y-4">
      <div>
        <h3 className="m-0 flex items-center gap-2 text-sm font-semibold text-white">
          <Download className="h-4 w-4 text-brand-light" />
          Import Data from Another Browser
        </h3>
        <p className="mt-1 mb-0 text-xs text-subtle">
          Bring over bookmarks, browsing history, and active session cookies from browsers installed on this computer.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="block space-y-1 text-xs">
          <span className="text-subtle-light">Source browser & profile</span>
          <select
            aria-label="Source browser profile"
            value={draft.sourceKey}
            onChange={(e) => onChangeDraft((prev) => ({ ...prev, sourceKey: e.target.value }))}
            className="w-full rounded-lg border border-white/10 bg-surface-input px-3 py-2 text-xs text-white outline-none focus:border-brand/60"
          >
            {detectedBrowsers.length === 0 && <option value="">No local browsers detected</option>}
            {detectedBrowsers.map((b) => (
              <option key={`${b.vendor}::${b.profileId}`} value={`${b.vendor}::${b.profileId}`}>
                {b.vendorLabel} — {b.profileName}
              </option>
            ))}
          </select>
        </label>

        <label className="block space-y-1 text-xs">
          <span className="text-subtle-light">Import into FlexCrew profile</span>
          <select
            aria-label="Target FlexCrew profile"
            value={draft.targetProfileId}
            onChange={(e) => onChangeDraft((prev) => ({ ...prev, targetProfileId: e.target.value }))}
            className="w-full rounded-lg border border-white/10 bg-surface-input px-3 py-2 text-xs text-white outline-none focus:border-brand/60"
          >
            {persistentProfiles.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="flex flex-wrap items-center gap-4 text-xs text-white">
        <label className="inline-flex cursor-pointer items-center gap-2">
          <input
            type="checkbox"
            checked={draft.includeBookmarks}
            disabled={selectedSource ? !selectedSource.capabilities.bookmarks : false}
            onChange={(e) =>
              onChangeDraft((prev) => ({ ...prev, includeBookmarks: e.target.checked }))
            }
          />
          Bookmarks
        </label>
        <label className="inline-flex cursor-pointer items-center gap-2">
          <input
            type="checkbox"
            checked={draft.includeHistory}
            disabled={selectedSource ? !selectedSource.capabilities.history : false}
            onChange={(e) =>
              onChangeDraft((prev) => ({ ...prev, includeHistory: e.target.checked }))
            }
          />
          Browsing history
        </label>
        <label className="inline-flex cursor-pointer items-center gap-2">
          <input
            type="checkbox"
            checked={draft.includeCookies}
            disabled={selectedSource ? !selectedSource.capabilities.cookies : false}
            onChange={(e) =>
              onChangeDraft((prev) => ({ ...prev, includeCookies: e.target.checked }))
            }
          />
          Cookies (active logins)
        </label>
      </div>

      {selectedSource?.capabilities.cookieNote && (
        <p className="m-0 rounded-lg border border-white/[0.08] bg-surface-input px-3 py-2 text-xs text-subtle">
          {selectedSource.capabilities.cookieNote}
        </p>
      )}

      <label className="block space-y-1 text-xs">
        <span className="text-subtle-light">Optional domain filter (comma-separated, leave blank for all)</span>
        <input
          aria-label="Domain filter"
          value={draft.domainFilterText}
          onChange={(e) =>
            onChangeDraft((prev) => ({ ...prev, domainFilterText: e.target.value }))
          }
          placeholder="e.g. github.com, linear.app, notion.so"
          className="w-full rounded-lg border border-white/10 bg-surface-input px-3 py-1.5 text-xs text-white outline-none placeholder:text-subtle-dim focus:border-brand/60"
        />
      </label>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={
            busyAction !== null ||
            !selectedSource ||
            (!draft.includeBookmarks && !draft.includeHistory && !draft.includeCookies)
          }
          onClick={onRunImport}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border-0 bg-brand px-3.5 py-2 text-xs font-medium text-brand-on disabled:opacity-40"
        >
          <Download className="h-3.5 w-3.5" />
          {busyAction === 'import-browser' ? 'Importing…' : 'Import from Selected Browser'}
        </button>

        <button
          type="button"
          disabled={busyAction !== null}
          onClick={() => onRunFileImport('bookmarks-html')}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/10 bg-transparent px-3 py-2 text-xs text-subtle-light hover:text-white disabled:opacity-40"
        >
          <FileUp className="h-3.5 w-3.5" />
          Import Bookmarks HTML…
        </button>

        <button
          type="button"
          disabled={busyAction !== null}
          onClick={() => onRunFileImport('cookies-file')}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/10 bg-transparent px-3 py-2 text-xs text-subtle-light hover:text-white disabled:opacity-40"
        >
          <FileUp className="h-3.5 w-3.5" />
          Import Cookies File…
        </button>
      </div>

      {result && (
        <div className="rounded-lg border border-emerald-500/25 bg-emerald-500/10 p-3 text-xs space-y-1">
          <div className="font-medium text-emerald-300">
            Imported {result.bookmarksImported} bookmark(s), {result.historyImported} history entry(s), and {result.cookiesImported} cookie(s).
          </div>
          {result.cookiesSkippedEncrypted > 0 && (
            <div className="text-amber-300">
              Skipped {result.cookiesSkippedEncrypted} encrypted cookie(s).
            </div>
          )}
          {result.warnings.map((w, idx) => (
            <div key={idx} className="text-amber-300">
              {w}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
