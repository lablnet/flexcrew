import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  BrowserImportResult,
  BrowserStoreSnapshot,
  DetectedBrowserProfile,
} from '@flexcrew/core/types/browserProfiles.js';
import type { BrowserSettingsFeedback } from './useBrowserSettingsFeedback.js';
import { useGuardedState } from './useGuardedState.js';

export interface BrowserImportDraft {
  sourceKey: string;
  targetProfileId: string;
  includeBookmarks: boolean;
  includeHistory: boolean;
  includeCookies: boolean;
  domainFilterText: string;
}

/** Split the comma/space separated domain filter; `undefined` means "all domains". */
function parseDomainFilters(raw: string): string[] | undefined {
  const list = raw
    .split(/[,\s]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  return list.length > 0 ? list : undefined;
}

const sourceKeyOf = (b: DetectedBrowserProfile) => `${b.vendor}::${b.profileId}`;

interface Options {
  snapshot: BrowserStoreSnapshot | null;
  setSnapshot: (snapshot: BrowserStoreSnapshot) => void;
  feedback: BrowserSettingsFeedback;
  /** Re-read cookie summaries after an import added cookies. */
  refreshCookies: (profileId: string) => Promise<void>;
}

/** Import card: detected source browsers, the import draft and running browser/file imports. */
export function useBrowserImportSettings({ snapshot, setSnapshot, feedback, refreshCookies }: Options) {
  const { runAction, reportError } = feedback;
  const [detectedBrowsers, setDetectedBrowsers] = useGuardedState<DetectedBrowserProfile[]>([]);
  const [importResult, setImportResult] = useGuardedState<BrowserImportResult | null>(null);
  const [importDraft, setImportDraft] = useState<BrowserImportDraft>({
    sourceKey: '',
    targetProfileId: 'default',
    includeBookmarks: true,
    includeHistory: true,
    includeCookies: false,
    domainFilterText: '',
  });

  const reloadDetected = useCallback(async () => {
    try {
      const detected = await window.agentApi.detectInstalledBrowsers();
      setDetectedBrowsers(detected);
      setImportDraft((prev) => ({
        ...prev,
        sourceKey: prev.sourceKey || (detected[0] ? sourceKeyOf(detected[0]) : ''),
      }));
    } catch (err) {
      reportError(err);
    }
  }, [reportError, setDetectedBrowsers]);

  useEffect(() => {
    void reloadDetected();
  }, [reloadDetected]);

  // Default the import target to the default profile once it is known (persistent profiles only).
  const targetInitialized = useRef(false);
  useEffect(() => {
    if (!snapshot || targetInitialized.current) return;
    targetInitialized.current = true;
    const target =
      snapshot.profiles.find((p) => p.id === snapshot.activeProfileId && p.persistent)?.id || 'default';
    setImportDraft((prev) => ({ ...prev, targetProfileId: target }));
  }, [snapshot]);

  // If the chosen target profile is deleted, fall back to the default so the draft
  // never submits an id that no longer exists (the <select> already shows the fallback).
  useEffect(() => {
    if (!snapshot) return;
    setImportDraft((prev) =>
      snapshot.profiles.some((p) => p.id === prev.targetProfileId)
        ? prev
        : { ...prev, targetProfileId: 'default' }
    );
  }, [snapshot]);

  /** Show the import outcome and refresh the data it changed. */
  const afterImport = useCallback(
    async (result: BrowserImportResult) => {
      setImportResult(result);
      const snap = await window.agentApi.getBrowserSnapshot();
      setSnapshot(snap);
      await refreshCookies(snap.activeProfileId);
    },
    [refreshCookies, setImportResult, setSnapshot]
  );

  const runBrowserImport = useCallback(
    () =>
      runAction('import-browser', async () => {
        const [vendor, profileId] = importDraft.sourceKey.split('::');
        if (!vendor || !profileId) throw new Error('Select a source browser profile first.');
        const result = await window.agentApi.importFromDetectedBrowser({
          vendor: vendor as DetectedBrowserProfile['vendor'],
          profileId,
          targetProfileId: importDraft.targetProfileId,
          includeBookmarks: importDraft.includeBookmarks,
          includeHistory: importDraft.includeHistory,
          includeCookies: importDraft.includeCookies,
          domainFilters: parseDomainFilters(importDraft.domainFilterText),
        });
        await afterImport(result);
      }),
    [afterImport, importDraft, runAction]
  );

  const runFileImport = useCallback(
    (kind: 'bookmarks-html' | 'cookies-file') =>
      runAction(`import-${kind}`, async () => {
        const result = await window.agentApi.importBrowserDataFile(
          kind,
          importDraft.targetProfileId,
          parseDomainFilters(importDraft.domainFilterText)
        );
        if (result) await afterImport(result);
      }),
    [afterImport, importDraft.domainFilterText, importDraft.targetProfileId, runAction]
  );

  const selectedSource = useMemo(
    () => detectedBrowsers.find((b) => sourceKeyOf(b) === importDraft.sourceKey) ?? null,
    [detectedBrowsers, importDraft.sourceKey]
  );
  const persistentProfiles = useMemo(
    () => (snapshot?.profiles ?? []).filter((p) => p.persistent),
    [snapshot?.profiles]
  );

  return {
    detectedBrowsers,
    selectedSource,
    persistentProfiles,
    importDraft,
    setImportDraft,
    importResult,
    reloadDetected,
    runBrowserImport,
    runFileImport,
  };
}
