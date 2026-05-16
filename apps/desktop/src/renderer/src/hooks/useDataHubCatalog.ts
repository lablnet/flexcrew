import { useCallback, useEffect, useRef, useState } from 'react';
import type { Dataset, ExtractionTemplate, ExportFormat } from '@flexcrew/core/types/datahub.js';

/** Load the catalog and report export paths locally without starting a new agent turn. */
export function useDataHubCatalog(processing: boolean) {
  const [datasets, setDatasets] = useState<Dataset[]>([]);
  const [templates, setTemplates] = useState<ExtractionTemplate[]>([]);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState<string | null>(null);

  const refreshVersion = useRef(0);
  useEffect(
    () => () => {
      refreshVersion.current++;
    },
    []
  );
  const [exportPath, setExportPath] = useState<string | null>(null);

  /** Refresh both collections together and ignore stale responses. */
  const loadData = useCallback(async () => {
    const version = ++refreshVersion.current;
    setLoading(true);
    try {
      if (window.agentApi?.listDatasets && window.agentApi?.listExtractionTemplates) {
        const [dList, tList] = await Promise.all([
          window.agentApi.listDatasets(),
          window.agentApi.listExtractionTemplates(),
        ]);
        if (version !== refreshVersion.current) return;
        setCatalogError(null);
        setDatasets(dList || []);
        setTemplates(tList || []);
      }
    } catch (e) {
      if (version === refreshVersion.current)
        setCatalogError(e instanceof Error ? e.message : String(e));
    } finally {
      if (version === refreshVersion.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData, processing]);

  /** Export saved records and report the resulting path without invoking the agent. */
  const handleExport = async (datasetId: string, format: ExportFormat) => {
    setExporting(datasetId);
    try {
      if (window.agentApi?.exportDataset) {
        const filePath = await window.agentApi.exportDataset(datasetId, format);
        setExportPath(filePath);
      }
    } catch (err) {
      setCatalogError(err instanceof Error ? err.message : String(err));
    } finally {
      setExporting(null);
    }
  };

  return {
    datasets,
    templates,
    catalogError,
    loading,
    exporting,
    exportPath,
    loadData,
    handleExport,
    setCatalogError,
  };
}
