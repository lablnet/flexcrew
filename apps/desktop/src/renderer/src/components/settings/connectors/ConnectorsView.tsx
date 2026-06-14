import { useMemo } from 'react';
import { Button } from '@lablnet/ui';
import { useConnectorSettings } from '../../../hooks/useConnectorSettings.js';
import { ActiveConnectorsList } from './ActiveConnectorsList.js';
import { ConnectorCatalogGrid } from './ConnectorCatalogGrid.js';
import { ConnectorSetupModal } from './ConnectorSetupModal.js';

export function ConnectorsView({
  disabled,
  onDirty,
}: {
  disabled?: boolean;
  onDirty: (dirty: boolean) => void;
}) {
  const {
    snapshot,
    filteredCatalog,
    searchQuery,
    setSearchQuery,
    activeCategory,
    setActiveCategory,
    selectedPreset,
    editingServer,
    isModalOpen,
    busy,
    testing,
    testResult,
    error,
    openPreset,
    openCustom,
    openEdit,
    closeModal,
    testConnection,
    saveConnection,
    removeConnection,
    authenticate,
    reload,
  } = useConnectorSettings(onDirty);

  const blocked = busy || disabled;

  const installedIds = useMemo(() => {
    const ids = new Set<string>();
    for (const server of snapshot?.servers ?? []) {
      if (server.presetId) ids.add(server.presetId);
      ids.add(server.name.toLowerCase());
    }
    return ids;
  }, [snapshot?.servers]);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold text-white">Connectors</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Connect local developer tools and remote services using the Model Context Protocol (MCP).
        </p>
      </div>

      {snapshot && (
        <p className="break-all text-xs text-muted-foreground">Workspace: {snapshot.projectRoot}</p>
      )}

      <div className="flex gap-2">
        <Button variant="outline" disabled={blocked} onClick={() => void reload()}>
          Reload integrations
        </Button>
      </div>

      {error && (
        <p role="alert" className="text-sm text-rose-300">
          {error}
        </p>
      )}

      {isModalOpen && snapshot && (
        <ConnectorSetupModal
          key={editingServer?.name ?? selectedPreset?.id ?? 'custom'}
          preset={selectedPreset}
          server={editingServer ?? undefined}
          revision={snapshot.revision}
          busy={!!blocked}
          testing={testing}
          testResult={testResult}
          onTest={testConnection}
          onSave={saveConnection}
          onCancel={closeModal}
          onDirty={onDirty}
        />
      )}

      <ActiveConnectorsList
        servers={snapshot?.servers ?? []}
        blocked={!!blocked}
        onAuthenticate={authenticate}
        onEdit={openEdit}
        onRemove={removeConnection}
        onAddConnector={openCustom}
      />

      <div className="pt-4 border-t border-white/10">
        <ConnectorCatalogGrid
          catalog={filteredCatalog}
          searchQuery={searchQuery}
          setSearchQuery={setSearchQuery}
          activeCategory={activeCategory}
          setActiveCategory={setActiveCategory}
          installedIds={installedIds}
          onConnect={openPreset}
          onAddCustom={openCustom}
        />
      </div>
    </div>
  );
}
