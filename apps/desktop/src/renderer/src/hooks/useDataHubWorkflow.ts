import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import type { ExtractionTemplate, DataHubRunResult } from '@flexcrew/core/types/datahub.js';
import type { MessageAttachment } from '../../../shared/types.js';
import type { DataHubBrowserHandle } from '../components/datahub/DataHubBrowserPane.js';

interface WorkflowOptions {
  sessionName: string;
  processing: boolean;
  browserRef: RefObject<DataHubBrowserHandle | null>;
  onSend(text: string, attachments?: MessageAttachment[]): void;
  loadData(): Promise<void>;
  setCatalogError(message: string): void;
}
/** Coordinate browser preparation and run outcomes without owning layout or catalog storage. */
export function useDataHubWorkflow({
  sessionName,
  processing,
  browserRef,
  onSend,
  loadData,
  setCatalogError,
}: WorkflowOptions) {
  const request = useRef(0);
  const runningRef = useRef(false);
  useEffect(() => {
    request.current++;
    runningRef.current = false;
    setRunResult(null);
    setRunError(null);
    setFailedTemplate(null);
    setRunning(null);
    return () => {
      request.current++;
    };
  }, [sessionName]);
  const [runResult, setRunResult] = useState<DataHubRunResult | null>(null);
  const [runError, setRunError] = useState<string | null>(null);
  const [failedTemplate, setFailedTemplate] = useState<ExtractionTemplate | null>(null);
  const [running, setRunning] = useState<string | null>(null);
  const prepareBrowser = useCallback(async () => {
    await browserRef.current?.prepareRun();
    const state = await window.agentApi.dataHubBrowserState(sessionName);
    if (state?.open && state.paused && !state.handoff)
      await window.agentApi.dataHubBrowserControl(sessionName, 'resume');
  }, [browserRef, sessionName]);

  /** Restore the shared browser before handing a new user request to the agent. */
  const sendWithBrowser = async (text: string, attachments?: MessageAttachment[]) => {
    if (processing || runningRef.current) return;
    try {
      await prepareBrowser();
      onSend(text, attachments);
    } catch (error) {
      setCatalogError(error instanceof Error ? error.message : String(error));
    }
  };

  /** Replay one saved workflow and refresh both successful and failed run summaries. */
  const handleRunTemplate = async (template: ExtractionTemplate) => {
    if (processing || runningRef.current) return;
    const token = ++request.current;
    runningRef.current = true;
    setRunning(template.id);
    setRunError(null);
    setRunResult(null);
    setFailedTemplate(null);
    try {
      await browserRef.current?.prepareRun();
      if (request.current !== token) return;
      const result = await window.agentApi.runDataHubTemplate(sessionName, template.id);
      if (request.current !== token) return;
      setRunResult(result);
      await loadData();
    } catch (error) {
      if (request.current !== token) return;
      setRunError(error instanceof Error ? error.message : String(error));
      setFailedTemplate(template);
      await loadData();
    } finally {
      if (request.current === token) {
        runningRef.current = false;
        setRunning(null);
      }
    }
  };

  return {
    runResult,
    setRunResult,
    runError,
    failedTemplate,
    running,
    prepareBrowser,
    sendWithBrowser,
    handleRunTemplate,
  };
}
