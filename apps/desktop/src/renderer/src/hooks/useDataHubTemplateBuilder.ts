import { dataHubErrorMessage } from '../lib/datahubErrors.js';
import { useEffect, useRef, useState } from 'react';
import type { PaginationConfig } from '@flexcrew/core/types/datahub.js';
import type { DataHubBrowserState } from '@flexcrew/core/types/datahubBrowser.js';
import type { BuilderAction, BuilderPreview } from '@flexcrew/core/types/datahubBuilder.js';

/** Own editor state and async feedback while native IPC retains the actual selectors and draft. */
export function useDataHubTemplateBuilder(
  sessionName: string,
  state: DataHubBrowserState | null,
  prepareSelection: () => Promise<void>,
  onCatalogChange: () => void
) {
  const [tab, setTab] = useState<'fields' | 'preview'>('fields');
  const [name, setName] = useState('Selected page data');
  const [scope, setScope] = useState<'single' | 'repeated'>('repeated');
  const [includeRecorded, setIncludeRecorded] = useState(false);
  const [paginationStrategy, setPaginationStrategy] = useState<'none' | 'next' | 'scroll'>('none');
  const [nextButtonSelector, setNextButtonSelector] = useState('');
  const [maxPages, setMaxPages] = useState(3);
  const [preview, setPreview] = useState<BuilderPreview | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const draft = state?.builder;
  const fields = draft?.fields ?? [];
  const root = fields.filter((field) => !field.parentId);
  const repeated =
    !!root[0]?.group &&
    root.every(
      (field) =>
        field.group?.selector === root[0].group?.selector &&
        field.group?.xpath === root[0].group?.xpath
    );
  const locked =
    busy || state?.execution?.status === 'running' || state?.execution?.status === 'waiting';
  const fingerprint = JSON.stringify(fields);
  useEffect(() => {
    setPreview(null);
    setNotice('');
  }, [fingerprint, scope, includeRecorded, paginationStrategy, nextButtonSelector, maxPages]);
  /** Keep late async feedback from updating a closed editor. */
  const perform = async (operation: () => Promise<void>) => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await operation();
    } catch (cause) {
      if (alive.current) setError(dataHubErrorMessage(cause));
    } finally {
      if (alive.current) setBusy(false);
    }
  };
  /** Forward bounded intent; page URLs, DOM identities, and selectors remain host-owned. */
  const action = (input: BuilderAction) =>
    perform(async () => {
      if (
        ['open-link', 'return-source'].includes(input.action) &&
        (state?.protocolVersion ?? 0) < 2
      )
        throw new Error(
          'Restart the Electron app to load linked-page extraction support, then try again.'
        );
      if (['start', 'open-link', 'return-source'].includes(input.action)) await prepareSelection();
      await window.agentApi.dataHubBuilderAction(sessionName, input);
      if (alive.current && ['open-link', 'return-source'].includes(input.action)) setTab('fields');
    });
  const pagination: PaginationConfig | undefined =
    paginationStrategy === 'none'
      ? { strategy: 'none', maxPages: 1 }
      : paginationStrategy === 'next'
        ? {
            strategy: 'next',
            nextButton: {
              object_type: 'css',
              object: nextButtonSelector.trim(),
              wait: 500,
            },
            maxPages,
          }
        : {
            strategy: 'scroll',
            scroll: { offset: 700, delay: 500 },
            maxPages,
          };
  const request = {
    name,
    scope: repeated ? scope : ('single' as const),
    includeRecorded,
    pagination,
  };
  /** Preview a fresh execution without creating a template or dataset. */
  const previewRows = () =>
    perform(async () => {
      if (paginationStrategy === 'next' && !nextButtonSelector.trim()) {
        throw new Error('Enter a CSS selector for the next-page button (e.g. a.next).');
      }
      const result = await window.agentApi.previewDataHubBuilder(sessionName, request);
      if (alive.current) {
        setPreview(result);
        setTab('preview');
      }
    });
  /** Explicitly validate again before persisting the human-authored definition. */
  const save = () =>
    perform(async () => {
      if (paginationStrategy === 'next' && !nextButtonSelector.trim()) {
        throw new Error('Enter a CSS selector for the next-page button (e.g. a.next).');
      }
      const result = await window.agentApi.saveDataHubBuilder(sessionName, request);
      if (alive.current)
        setNotice(
          `Template ${result.status}: ${result.template.name} · ${result.rowCount} verified rows`
        );
      onCatalogChange();
    });
  return {
    tab,
    setTab,
    name,
    setName,
    scope,
    setScope,
    includeRecorded,
    setIncludeRecorded,
    paginationStrategy,
    setPaginationStrategy,
    nextButtonSelector,
    setNextButtonSelector,
    maxPages,
    setMaxPages,
    preview,
    error,
    notice,
    busy,
    locked,
    draft,
    fields,
    root,
    repeated,
    perform,
    action,
    previewRows,
    save,
  };
}
