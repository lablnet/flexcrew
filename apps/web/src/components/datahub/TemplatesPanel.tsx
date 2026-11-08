import { useState, type FormEvent } from 'react';
import { Play, Trash2 } from 'lucide-react';
import { InlineError } from '@flexcrew/ui';
import { useTemplates } from '../../hooks/useTemplates.js';
import { buildTemplate } from '../../lib/templateForm.js';

const field = 'w-full rounded-lg border border-white/10 bg-surface-input px-2.5 py-1.5 text-xs text-white outline-none focus:border-brand';

/** Pull rows out of a public web page with simple selectors, by hand or on a repeat. Each run is saved as a dataset you can compare. */
export function TemplatesPanel({ onDatasets }: { onDatasets: () => void }) {
  const t = useTemplates(onDatasets);
  const [form, setForm] = useState({ name: '', url: '', rowSelector: '', fieldLines: '', intervalHours: '' });
  const [formError, setFormError] = useState<string | null>(null);
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const { input, error } = buildTemplate(form);
    setFormError(error);
    if (input) void t.save(input).then(() => setForm({ name: '', url: '', rowSelector: '', fieldLines: '', intervalHours: '' }));
  };

  return (
    <details className="mb-3 rounded-xl border border-white/10 bg-white/[0.02] p-3 text-xs text-subtle-light">
      <summary className="cursor-pointer text-white">Extract from a web page ({t.templates.length} templates)</summary>
      <div className="mt-3 space-y-3">
        {(t.error || formError) && <InlineError message={(formError ?? t.error)!} />}
        {t.note && <p role="status" className="m-0 text-white">{t.note}</p>}
        <form onSubmit={submit} className="space-y-2">
          <div className="grid gap-2 sm:grid-cols-2">
            <input aria-label="Template name" placeholder="Name (e.g. Laptop prices)" value={form.name} onChange={set('name')} className={field} />
            <input aria-label="Page address" placeholder="https://example.com/list" value={form.url} onChange={set('url')} className={field} />
            <input aria-label="Row selector" placeholder="Row selector (e.g. li.product)" value={form.rowSelector} onChange={set('rowSelector')} className={field} />
            <input aria-label="Repeat every hours" placeholder="Repeat every N hours (optional)" value={form.intervalHours} onChange={set('intervalHours')} className={field} />
          </div>
          <textarea aria-label="Fields" rows={3} placeholder={'One field per line:\nTitle = h2.title\nLink = a.title @href\nPrice = .price'} value={form.fieldLines} onChange={set('fieldLines')} className={`${field} font-mono`} />
          <p className="m-0 text-3xs text-subtle-dim">Selectors: tag, .class, #id, [attr], [attr=value], space and &gt;. The page is read as served: content a site builds with JavaScript is not seen.</p>
          <button type="submit" className="cursor-pointer rounded-md border-0 bg-brand px-3 py-1.5 text-xs font-medium text-brand-on">Save template</button>
        </form>
        <ul className="m-0 list-none space-y-1.5 p-0">
          {t.templates.map((tpl) => (
            <li key={tpl.id} className="flex items-center justify-between gap-2 rounded-lg border border-white/10 px-2.5 py-1.5">
              <span className="min-w-0">
                <span className="block truncate text-white">{tpl.name}{tpl.intervalHours ? ` · every ${tpl.intervalHours}h` : ''}</span>
                <span className="block truncate text-3xs text-subtle-dim">{tpl.lastStatus ?? 'Not run yet'}</span>
              </span>
              <span className="flex shrink-0 items-center gap-1">
                <button type="button" disabled={t.runningId === tpl.id} onClick={() => void t.run(tpl.id)} aria-label={`Run ${tpl.name}`} className="cursor-pointer rounded-md border border-white/10 bg-white/5 p-1.5 text-white hover:bg-white/10 disabled:opacity-40"><Play className="h-3 w-3" /></button>
                <button type="button" onClick={() => void t.remove(tpl.id)} aria-label={`Delete ${tpl.name}`} className="cursor-pointer border-0 bg-transparent p-1.5 text-subtle hover:text-red-300"><Trash2 className="h-3 w-3" /></button>
              </span>
            </li>
          ))}
        </ul>
      </div>
    </details>
  );
}
