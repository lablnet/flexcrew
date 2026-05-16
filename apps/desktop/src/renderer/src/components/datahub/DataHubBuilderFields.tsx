import { resolveBrowserLink } from '@flexcrew/core/services/datahub/browserLinks.js';
import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Link2, Type, Image, Trash2, CornerDownRight } from 'lucide-react';
import type {
  BrowserElementPick,
  BuilderAction,
  BuilderField,
} from '@flexcrew/core/types/datahubBuilder.js';

export const builderButton =
  'inline-flex items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-[11px] text-[#d4d4df] hover:bg-white/10 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer';
export const builderInput =
  'w-full min-w-0 rounded-lg border border-white/10 bg-[#202027] px-2.5 py-2 text-xs text-white outline-none focus:border-emerald-500/60';

/** Label one inspected node with a typed value, keeping the form separate from the editor workflow. */
export function DataHubBuilderSelection({
  selection,
  locked,
  action,
}: {
  selection: BrowserElementPick;
  locked: boolean;
  action(input: BuilderAction): Promise<void>;
}) {
  const [label, setLabel] = useState('');
  const [type, setType] = useState<'text' | 'href' | 'src'>('text');
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    setLabel('');
    setType(selection.href !== undefined ? 'href' : selection.src !== undefined ? 'src' : 'text');
    input.current?.focus();
  }, [selection.id]);
  return (
    <form
      className="rounded-xl border border-emerald-400/25 bg-emerald-400/5 p-3 space-y-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (!locked && label.trim())
          void action({ action: 'add', selectionId: selection.id, name: label, dataType: type });
      }}
    >
      <p className="m-0 truncate text-[11px] text-emerald-200" title={selection.text}>
        Selected {selection.tag}:{' '}
        {selection.text || selection.href || selection.src || '(empty content)'}
      </p>
      <div className="flex items-center gap-2">
        <input
          ref={input}
          aria-label="Selected field label"
          className={builderInput}
          value={label}
          maxLength={80}
          onChange={(event) => setLabel(event.target.value)}
          placeholder="Name this column…"
        />
        <select
          aria-label="Selected field value"
          className={builderInput + ' !w-auto'}
          value={type}
          onChange={(event) => setType(event.target.value as typeof type)}
        >
          <option value="text">Text</option>
          {selection.href !== undefined && <option value="href">Link URL</option>}
          {selection.src !== undefined && <option value="src">Image URL</option>}
        </select>
        <button
          className={builderButton + ' !bg-emerald-500/20 !text-emerald-200 shrink-0'}
          disabled={locked || !label.trim()}
        >
          Add field
        </button>
      </div>
      {selection.group && (
        <p className="m-0 text-[10px] text-[#9bafa5]">
          {selection.group.count} similar records detected
        </p>
      )}
    </form>
  );
}

/** Render saved draft columns and explicit entry points to their linked detail-page fields. */
export function DataHubBuilderFieldList({
  fields,
  allFields,
  locked,
  action,
  sourceUrl,
}: {
  sourceUrl?: string;
  fields: BuilderField[];
  allFields: BuilderField[];
  locked: boolean;
  action(input: BuilderAction): Promise<void>;
}) {
  return (
    <ul className="m-0 list-none p-0 space-y-1.5">
      {fields.map((field) => {
        const Icon = field.dataType === 'href' ? Link2 : field.dataType === 'src' ? Image : Type;
        let destination = '';
        let linkError = '';
        if (field.dataType === 'href') {
          try {
            destination = resolveBrowserLink(field.sample, field.baseUrl ?? sourceUrl ?? '');
          } catch (error) {
            linkError = error instanceof Error ? error.message : String(error);
          }
        }
        const children = allFields.filter((child) => child.parentId === field.id);
        return (
          <li key={field.id} className="rounded-xl border border-white/10 bg-white/[0.025] p-2.5">
            <div className="flex items-center gap-2">
              <Icon size={13} className="shrink-0 text-emerald-300/80" />
              <strong className="min-w-0 flex-1 truncate font-medium text-white">
                {field.name}
              </strong>
              <span className="rounded bg-white/5 px-1.5 py-0.5 text-[9px] uppercase text-[#9696a6]">
                {field.dataType === 'href' ? 'URL' : field.dataType}
              </span>
              <button
                type="button"
                aria-label={`Remove field ${field.name}`}
                title={`Remove field ${field.name}`}
                disabled={locked}
                onClick={() => void action({ action: 'remove', fieldId: field.id })}
                className="rounded p-1 text-[#858595] hover:bg-red-400/10 hover:text-red-300 bg-transparent border-0 cursor-pointer disabled:opacity-40"
              >
                <Trash2 size={12} />
              </button>
            </div>
            <div className="mt-1 flex items-center justify-between gap-2">
              <span className="truncate text-[10px] text-[#858595]" title={field.sample}>
                {field.sample || 'Empty sample'}
              </span>
              {field.dataType === 'href' && !field.parentId && (
                <button
                  type="button"
                  disabled={locked || !!linkError}
                  title={destination || linkError}
                  onClick={() => void action({ action: 'open-link', fieldId: field.id })}
                  className="inline-flex shrink-0 items-center gap-1 text-[10px] text-emerald-300 bg-transparent border-0 cursor-pointer hover:underline disabled:opacity-40"
                >
                  <ArrowUpRight size={12} />
                  Open link & add fields
                </button>
              )}
            </div>
            {field.dataType === 'href' && (
              <p
                className={
                  'm-0 mt-1 truncate text-[9px] ' +
                  (linkError ? 'text-amber-300' : 'text-[#858595]')
                }
                title={destination || linkError}
              >
                {linkError || destination}
              </p>
            )}
            {!!children.length && (
              <p className="m-0 mt-2 inline-flex items-center gap-1 text-[10px] text-emerald-200/70">
                <CornerDownRight size={11} />
                {children.map((child) => child.name).join(' · ')}
              </p>
            )}
          </li>
        );
      })}
    </ul>
  );
}
