import { useEffect, useRef } from 'react';
import { MousePointer2, Plus, X, ArrowLeft, Eye, Save, Loader2, Check, Layers } from 'lucide-react';
import type { DataHubBrowserState } from '@flexcrew/core/types/datahubBrowser.js';
import { useDataHubTemplateBuilder } from '../../hooks/useDataHubTemplateBuilder.js';
import {
  DataHubBuilderFieldList,
  DataHubBuilderSelection,
  builderButton,
  builderInput,
} from './DataHubBuilderFields.js';
import { DataHubRecordsTable } from './DataHubRecordsTable.js';

/** Compose a compact field editor with a separate review tab, leaving the shared browser visible. */
export function DataHubTemplateBuilder({
  sessionName,
  state,
  prepareSelection,
  onCatalogChange,
  onClose,
}: {
  sessionName: string;
  state: DataHubBrowserState | null;
  prepareSelection(): Promise<void>;
  onCatalogChange(): void;
  onClose(): void;
}) {
  const editor = useDataHubTemplateBuilder(sessionName, state, prepareSelection, onCatalogChange);
  const { draft, fields, locked, action } = editor;
  const result = useRef<HTMLDivElement>(null);
  // Bring newly extracted rows into the editor viewport without expanding over the native page.
  useEffect(() => {
    if (editor.preview && editor.tab === 'preview')
      result.current?.scrollIntoView({ block: 'nearest' });
  }, [editor.preview, editor.tab]);
  const visible = fields.filter((field) => field.parentId === draft?.detail?.fieldId);
  const parent = fields.find((field) => field.id === draft?.detail?.fieldId);
  return (
    <section
      aria-label="Point-and-click template builder"
      className="flex shrink-0 min-h-0 flex-col border-y border-indigo-400/20 bg-surface-sidebar text-xs text-white"
      style={{ height: '46%', minHeight: 180, maxHeight: 420 }}
    >
      <div className="flex shrink-0 items-center gap-2 px-3 pt-2.5 pb-2">
        <span className="rounded-lg bg-indigo-500/10 p-1.5 text-indigo-300">
          <MousePointer2 size={13} />
        </span>
        <strong className="flex-1 font-medium">Template builder</strong>
        <span className="text-2xs text-subtle-muted">{fields.length} fields</span>
        <button
          type="button"
          title="Close builder"
          aria-label="Close builder"
          className="border-0 bg-transparent p-1 text-subtle-muted hover:text-white cursor-pointer"
          onClick={() =>
            void editor.perform(async () => {
              await window.agentApi.dataHubBuilderAction(sessionName, { action: 'stop' });
              onClose();
            })
          }
        >
          <X size={14} />
          <span className="sr-only">Close builder</span>
        </button>
      </div>
      <div
        className="flex shrink-0 gap-4 border-b border-white/10 px-3"
        role="tablist"
        aria-label="Builder sections"
      >
        {(['fields', 'preview'] as const).map((tab) => (
          <button
            type="button"
            role="tab"
            aria-selected={editor.tab === tab}
            key={tab}
            onClick={() => editor.setTab(tab)}
            className={
              'border-0 border-b-2 bg-transparent px-0 py-2 text-micro cursor-pointer ' +
              (editor.tab === tab
                ? 'border-indigo-400 text-indigo-300'
                : 'border-transparent text-subtle-muted hover:text-white')
            }
          >
            {tab === 'fields' ? 'Fields' : 'Preview & save'}
          </button>
        ))}
      </div>
      <div className="flex-1 min-h-0 overflow-auto p-3 space-y-3">
        {(editor.error || draft?.error) && (
          <p
            role="alert"
            className="m-0 rounded-lg bg-red-400/10 px-2.5 py-2 text-micro text-red-300"
          >
            {editor.error || draft?.error}
          </p>
        )}
        {editor.notice && (
          <p
            role="status"
            className="m-0 flex gap-1.5 rounded-lg bg-indigo-400/10 p-2 text-indigo-200"
          >
            <Check size={13} />
            {editor.notice}
          </p>
        )}
        {editor.tab === 'fields' ? (
          <>
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="m-0 text-2xs uppercase tracking-wider text-subtle-muted">
                  {parent ? 'Detail page' : 'Source page'}
                </p>
                <p
                  className="m-0 mt-1 truncate text-micro text-subtle-light"
                  title={draft?.detail?.url ?? draft?.sourceUrl}
                >
                  {parent ? `Source → ${parent.name}` : 'Select the columns you need'}
                </p>
              </div>
              {parent && (
                <button
                  type="button"
                  className={builderButton + ' shrink-0'}
                  disabled={locked}
                  onClick={() => void action({ action: 'return-source' })}
                >
                  <ArrowLeft size={12} />
                  Return to source
                </button>
              )}
            </div>
            {draft?.selection && (
              <DataHubBuilderSelection
                selection={draft.selection}
                locked={locked}
                action={action}
              />
            )}
            {draft?.picking && (
              <p
                role="status"
                className="m-0 rounded-xl border border-dashed border-indigo-400/30 p-3 text-micro text-indigo-200"
              >
                Click page content below to select it. Links won’t open. Press Escape to cancel.
              </p>
            )}
            {!visible.length && !draft?.selection && !draft?.picking && (
              <div className="rounded-xl border border-dashed border-white/10 px-4 py-5 text-center">
                <Layers size={18} className="mx-auto mb-2 text-subtle-dim" />
                <p className="m-0 text-micro text-subtle-muted">
                  {parent
                    ? 'Pick fields on this detail page. They’ll be extracted from each linked record.'
                    : 'Pick a name, website, image, or any page text to create your first column.'}
                </p>
              </div>
            )}
            <DataHubBuilderFieldList
              fields={visible}
              allFields={fields}
              sourceUrl={draft?.sourceUrl}
              locked={locked}
              action={action}
            />
            {!!fields.length && !parent && (
              <button
                type="button"
                disabled={locked}
                className="border-0 bg-transparent p-0 text-2xs text-subtle-muted hover:text-red-300 cursor-pointer"
                onClick={() => void action({ action: 'clear' })}
              >
                Clear draft
              </button>
            )}
          </>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1 text-2xs text-subtle-muted">
                Template name
                <input
                  aria-label="Builder template name"
                  className={builderInput}
                  maxLength={120}
                  value={editor.name}
                  onChange={(event) => editor.setName(event.target.value)}
                />
              </label>
              <label className="space-y-1 text-2xs text-subtle-muted">
                Records
                <select
                  aria-label="Builder record scope"
                  className={builderInput}
                  value={editor.repeated ? editor.scope : 'single'}
                  onChange={(event) => editor.setScope(event.target.value as typeof editor.scope)}
                >
                  <option value="single">One selected record</option>
                  {editor.repeated && (
                    <option value="repeated">
                      All similar records ({editor.root[0].group!.count} observed)
                    </option>
                  )}
                </select>
              </label>
            </div>
            <div className="space-y-2 rounded-lg border border-white/10 bg-surface-sidebar p-2.5">
              <div className="flex items-center justify-between">
                <span className="text-2xs font-medium text-indigo-300">Multi-page pagination</span>
                <span className="text-3xs text-subtle-muted">Collect records across pages</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1 text-2xs text-subtle-muted">
                  Pagination type
                  <select
                    aria-label="Pagination strategy"
                    className={builderInput}
                    value={editor.paginationStrategy}
                    onChange={(e) => editor.setPaginationStrategy(e.target.value as any)}
                  >
                    <option value="none">None (single page)</option>
                    <option value="next">Next page button</option>
                    <option value="scroll">Infinite scroll</option>
                  </select>
                </label>
                {editor.paginationStrategy !== 'none' && (
                  <label className="space-y-1 text-2xs text-subtle-muted">
                    Max pages
                    <input
                      aria-label="Max pages"
                      type="number"
                      min={1}
                      max={20}
                      className={builderInput}
                      value={editor.maxPages}
                      onChange={(e) =>
                        editor.setMaxPages(Math.max(1, Math.min(20, Number(e.target.value) || 1)))
                      }
                    />
                  </label>
                )}
              </div>
              {editor.paginationStrategy === 'next' && (
                <label className="block space-y-1 text-2xs text-subtle-muted">
                  Next page button selector (CSS)
                  <input
                    aria-label="Next button selector"
                    className={builderInput}
                    placeholder="e.g. a.next, [rel=next], button[aria-label=Next]"
                    value={editor.nextButtonSelector}
                    onChange={(e) => editor.setNextButtonSelector(e.target.value)}
                  />
                </label>
              )}
            </div>
            {!!state?.recordedTemplates.length && (
              <label className="flex items-center gap-2 text-2xs text-subtle-muted">
                <input
                  type="checkbox"
                  checked={editor.includeRecorded}
                  onChange={(event) => editor.setIncludeRecorded(event.target.checked)}
                />
                Include recorded navigation/setup
              </label>
            )}
            {fields.some((field) => field.parentId) && (
              <p className="m-0 rounded-lg bg-indigo-500/5 p-2 text-2xs text-indigo-200">
                List → detail page · Opens each link in this browser and joins its fields to the
                source record. Missing links stay empty. Up to 100 linked pages per run.
              </p>
            )}
            {editor.preview ? (
              <div ref={result}>
                <p className="m-0 mb-2 text-indigo-200">
                  Preview: {editor.preview.rowCount} rows ({editor.preview.rows.length} shown)
                </p>
                <div className="max-h-40 overflow-auto rounded-lg border border-white/10">
                  <DataHubRecordsTable rows={editor.preview.rows} compact />
                </div>
                <details className="mt-2 text-2xs text-subtle-muted">
                  <summary className="cursor-pointer">Generated template JSON</summary>
                  <pre className="max-h-40 overflow-auto">
                    {JSON.stringify(editor.preview.templates, null, 2)}
                  </pre>
                </details>
              </div>
            ) : (
              <p className="m-0 py-3 text-micro text-subtle-muted">
                Preview reopens the source URL and extracts actual records. Nothing is saved until
                you choose Save.
              </p>
            )}
          </>
        )}
      </div>
      <div className="flex shrink-0 items-center justify-between gap-2 border-t border-white/10 px-3 py-2">
        {editor.busy ? (
          <>
            <span
              role="status"
              className="inline-flex items-center gap-2 text-micro text-subtle-muted"
            >
              <Loader2 size={13} className="animate-spin" />
              Working…
            </span>
            <button
              type="button"
              className={builderButton}
              onClick={() => void window.agentApi.dataHubBrowserControl(sessionName, 'cancel-run')}
            >
              Cancel run
            </button>
          </>
        ) : editor.tab === 'fields' ? (
          <>
            <button
              type="button"
              className={builderButton + ' !bg-indigo-500/15 !text-indigo-200'}
              disabled={locked || !state?.open || !!state.handoff}
              onClick={() => void action({ action: draft?.picking ? 'stop' : 'start' })}
            >
              <Plus size={12} />
              {draft?.picking ? 'Cancel selection' : 'Pick a field'}
            </button>
            <button
              type="button"
              className={builderButton}
              disabled={!fields.length || !!draft?.selection}
              onClick={() => editor.setTab('preview')}
            >
              <Eye size={12} />
              Review
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              className={builderButton}
              disabled={locked || !fields.length || !editor.name.trim() || !!draft?.selection}
              onClick={() => void editor.previewRows()}
            >
              <Eye size={12} />
              Preview rows
            </button>
            <button
              type="button"
              className={builderButton + ' !bg-indigo-500/20 !text-indigo-200'}
              disabled={
                locked || !editor.preview?.rowCount || !editor.name.trim() || !!draft?.selection
              }
              onClick={() => void editor.save()}
            >
              <Save size={12} />
              Validate &amp; save template
            </button>
          </>
        )}
      </div>
    </section>
  );
}
