import { useEffect, useRef } from 'react';
import type { useDataHubTemplateBuilder } from '../../hooks/useDataHubTemplateBuilder.js';
import { DataHubRecordsTable } from './DataHubRecordsTable.js';
import { builderInput } from './DataHubBuilderFields.js';

interface DataHubBuilderPreviewProps {
  editor: ReturnType<typeof useDataHubTemplateBuilder>;
  hasRecordedTemplates: boolean;
}

export function DataHubBuilderPreview({ editor, hasRecordedTemplates }: DataHubBuilderPreviewProps) {
  const { fields } = editor;
  const result = useRef<HTMLDivElement>(null);
  // Bring newly extracted rows into the editor viewport without expanding over the native page.
  useEffect(() => {
    if (editor.preview)
      result.current?.scrollIntoView({ block: 'nearest' });
  }, [editor.preview]);
  return (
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
              onChange={(e) => editor.setPaginationStrategy(e.target.value as typeof editor.paginationStrategy)}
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
      {hasRecordedTemplates && (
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
  );
}
