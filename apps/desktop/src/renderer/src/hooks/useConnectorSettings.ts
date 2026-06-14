import { useIntegrationRefresh } from './useIntegrationRefresh.js';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { IntegrationSnapshot, McpSettingsInput } from '../../../shared/types/settings.js';
import type {
  ConnectorCategory,
  ConnectorPreset,
  ConnectorTestResult,
} from '@flexcrew/core/types/connectors.js';

type Server = IntegrationSnapshot['servers'][number];

export function useConnectorSettings(onDirty: (dirty: boolean) => void) {
  const [snapshot, setSnapshot] = useState<IntegrationSnapshot | null>(null);
  const [catalog, setCatalog] = useState<ConnectorPreset[]>([]);
  const [activeCategory, setActiveCategory] = useState<ConnectorCategory | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedPreset, setSelectedPreset] = useState<ConnectorPreset | null>(null);
  const [editingServer, setEditingServer] = useState<Server | null>(null);
  const [isNewCustom, setIsNewCustom] = useState(false);
  const [busy, setBusy] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<ConnectorTestResult | null>(null);
  const [error, setError] = useState('');
  useIntegrationRefresh(busy, setSnapshot);

  const loadData = useCallback(async () => {
    setBusy(true);
    setError('');
    try {
      const [integrations, presets] = await Promise.all([
        window.agentApi.getIntegrations(),
        window.agentApi.getConnectorCatalog(),
      ]);
      setSnapshot(integrations);
      setCatalog(presets || []);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load connectors.');
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const openPreset = useCallback(
    (preset: ConnectorPreset) => {
      setSelectedPreset(preset);
      setEditingServer(null);
      setIsNewCustom(false);
      setTestResult(null);
      onDirty(true);
    },
    [onDirty]
  );

  const openCustom = useCallback(() => {
    setSelectedPreset(null);
    setEditingServer(null);
    setIsNewCustom(true);
    setTestResult(null);
    onDirty(true);
  }, [onDirty]);

  const openEdit = useCallback(
    (server: Server) => {
      setEditingServer(server);
      const matchedPreset = catalog.find((p) => p.id === server.presetId) || null;
      setSelectedPreset(matchedPreset);
      setIsNewCustom(!matchedPreset && !server.presetId);
      setTestResult(null);
      onDirty(true);
    },
    [catalog, onDirty]
  );

  const closeModal = useCallback(() => {
    setSelectedPreset(null);
    setEditingServer(null);
    setIsNewCustom(false);
    setTestResult(null);
    onDirty(false);
  }, [onDirty]);

  const testConnection = useCallback(async (input: McpSettingsInput) => {
    setTesting(true);
    setTestResult(null);
    try {
      const result = await window.agentApi.testConnector(input);
      setTestResult(result);
      return result;
    } catch (e: any) {
      const result: ConnectorTestResult = {
        ok: false,
        toolCount: 0,
        toolNames: [],
        error: e?.message || String(e),
      };
      setTestResult(result);
      return result;
    } finally {
      setTesting(false);
    }
  }, []);

  const saveConnection = useCallback(
    async (input: McpSettingsInput) => {
      setBusy(true);
      setError('');
      try {
        const next = await window.agentApi.saveMcpServer(input);
        setSnapshot(next);
        closeModal();
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Failed to save connector.');
      } finally {
        setBusy(false);
      }
    },
    [closeModal]
  );

  const removeConnection = useCallback(
    async (name: string, scope: 'global' | 'local') => {
      if (!snapshot) return;
      if (!window.confirm(`Remove ${name} from ${scope} configuration?`)) return;
      setBusy(true);
      setError('');
      try {
        const next = await window.agentApi.removeMcpServer(name, scope, snapshot.revision);
        setSnapshot(next);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Failed to remove connector.');
      } finally {
        setBusy(false);
      }
    },
    [snapshot]
  );

  const authenticate = useCallback(
    async (name: string, disconnect = false) => {
      if (!snapshot) return;
      setBusy(true);
      setError('');
      try {
        const action = disconnect
          ? window.agentApi.disconnectConnector
          : window.agentApi.authorizeConnector;
        setSnapshot(await action(name, snapshot.revision));
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Connector authentication failed.');
      } finally {
        setBusy(false);
      }
    },
    [snapshot]
  );

  const reload = useCallback(async () => {
    setBusy(true);
    setError('');
    try {
      const next = await window.agentApi.reloadIntegrations();
      setSnapshot(next);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to reload integrations.');
    } finally {
      setBusy(false);
    }
  }, []);

  const filteredCatalog = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return catalog.filter((preset) => {
      if (preset.id === 'custom') return false;
      if (activeCategory !== 'all' && preset.category !== activeCategory) return false;
      if (!q) return true;
      const matchName = preset.name.toLowerCase().includes(q);
      const matchId = preset.id.toLowerCase().includes(q);
      const matchDesc = preset.description.toLowerCase().includes(q);
      const matchCategory = preset.category.toLowerCase().includes(q);
      const matchCaps = preset.capabilities.some((c) => c.toLowerCase().includes(q));
      return matchName || matchId || matchDesc || matchCategory || matchCaps;
    });
  }, [catalog, activeCategory, searchQuery]);

  const isModalOpen = selectedPreset !== null || editingServer !== null || isNewCustom;

  return {
    snapshot,
    catalog,
    filteredCatalog,
    searchQuery,
    setSearchQuery,
    activeCategory,
    setActiveCategory,
    selectedPreset,
    editingServer,
    isNewCustom,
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
  };
}
