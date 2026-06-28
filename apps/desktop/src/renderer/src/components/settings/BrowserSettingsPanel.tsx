import { useBrowserSettings } from '../../hooks/useBrowserSettings.js';
import { ConfirmDialog } from '../ui/ConfirmDialog.js';
import { InlineError } from '../ui/InlineError.js';
import { SkeletonList } from '../ui/Skeleton.js';
import { BrowserImportCard } from './browser/BrowserImportCard.js';
import { BrowserPermissionsCard } from './browser/BrowserPermissionsCard.js';
import { BrowserProfilesCard } from './browser/BrowserProfilesCard.js';
import { ChromeBridgeCard } from './browser/ChromeBridgeCard.js';

/** Composition root for Settings → Browser & network (profiles, importer, permissions, Chrome bridge). */
export function BrowserSettingsPanel() {
  const { loading, confirm, snapshot, busyAction, error, notice, reload, profiles, importer, permissions, bridge } =
    useBrowserSettings();

  return (
    <div className="mt-6 space-y-5">
      {error && (
        <InlineError
          title="Browser settings error"
          message={error}
          onRetry={reload}
          retryLabel="Reload"
        />
      )}
      {notice && (
        <p
          role="status"
          className="m-0 rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300"
        >
          {notice}
        </p>
      )}

      {loading ? (
        <SkeletonList rows={4} rowClassName="h-40" label="Loading browser settings" />
      ) : (
        <>
          <ChromeBridgeCard
            backendMode={snapshot?.backendMode ?? 'embedded'}
            status={bridge.bridgeStatus}
            extensionIdInput={bridge.extensionIdInput}
            busyAction={busyAction}
            onExtensionIdChange={bridge.setExtensionIdInput}
            onSelectBackend={bridge.setBackendMode}
            onInstallHost={bridge.installNativeHost}
            onUninstallHost={bridge.requestUninstall}
            onRefreshTabs={bridge.refreshChromeTabs}
            onFocusTab={bridge.focusChromeTab}
          />

          <BrowserProfilesCard
            profiles={snapshot?.profiles ?? []}
            activeProfileId={snapshot?.activeProfileId ?? 'default'}
            historyCount={snapshot?.historyCount ?? 0}
            bookmarkCount={snapshot?.bookmarks.length ?? 0}
            cookies={profiles.cookieSummary}
            newProfileName={profiles.newProfileName}
            busyAction={busyAction}
            onNewProfileNameChange={profiles.setNewProfileName}
            onSelectProfile={profiles.selectProfile}
            onCreateProfile={profiles.createProfile}
            onDeleteProfile={profiles.requestDeleteProfile}
            onClearCookies={profiles.requestClearCookies}
            onClearHistory={profiles.requestClearHistory}
          />

          <BrowserImportCard
            detectedBrowsers={importer.detectedBrowsers}
            selectedSource={importer.selectedSource}
            persistentProfiles={importer.persistentProfiles}
            draft={importer.importDraft}
            result={importer.importResult}
            busyAction={busyAction}
            onChangeDraft={importer.setImportDraft}
            onRunImport={importer.runBrowserImport}
            onRunFileImport={importer.runFileImport}
          />

          <BrowserPermissionsCard
            permissions={snapshot?.sitePermissions ?? []}
            newPattern={permissions.newRulePattern}
            newPolicy={permissions.newRulePolicy}
            busyAction={busyAction}
            onNewPatternChange={permissions.setNewRulePattern}
            onNewPolicyChange={permissions.setNewRulePolicy}
            onAddRule={permissions.addSitePermission}
            onUpdateRule={permissions.updateSitePermission}
            onRemoveRule={permissions.removeSitePermission}
          />
        </>
      )}

      {confirm && (
        <ConfirmDialog
          open
          title={confirm.title}
          description={confirm.description}
          confirmLabel={confirm.confirmLabel}
          destructive
          onConfirm={confirm.accept}
          onCancel={confirm.cancel}
        />
      )}
    </div>
  );
}
