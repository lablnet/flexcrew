import { useState, type FormEvent } from 'react';
import { Brain, Plus, Trash2 } from 'lucide-react';
import { EmptyState, InlineError, Skeleton } from '@flexcrew/ui';
import { useApi } from '../../hooks/useApi.js';
import { errorMessage, useLoader } from '../../hooks/useAsync.js';

/** Settings → Agent memory: Postgres-backed persistent facts injected into every chat run. */
export function AgentMemorySection() {
  const api = useApi();
  const { data, loading, error, setData } = useLoader(() => api.listMemories(), [api]);
  const memories = data ?? [];
  const [content, setContent] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);

  const add = async (e: FormEvent) => {
    e.preventDefault();
    if (!content.trim()) return;
    setActionError(null);
    try {
      const created = await api.createMemory(content.trim());
      setData([created, ...memories]);
      setContent('');
    } catch (err) {
      setActionError(errorMessage(err));
    }
  };

  const remove = async (id: string) => {
    setActionError(null);
    try {
      await api.deleteMemory(id);
      setData(memories.filter((m) => m.id !== id));
    } catch (err) {
      setActionError(errorMessage(err));
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-start gap-4">
        <div className="rounded-2xl bg-brand/10 p-3 ring-1 ring-brand/20">
          <Brain className="h-6 w-6 text-brand-lighter" />
        </div>
        <div>
          <h2 className="m-0 text-xl font-semibold text-white">Agent memory</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Facts and preferences FlexCrew remembers across all of your conversations.
          </p>
        </div>
      </div>

      {(actionError ?? error) && <InlineError message={(actionError ?? error)!} />}

      <form onSubmit={(e) => void add(e)} className="flex gap-2 rounded-2xl border border-white/10 bg-white/[0.02] p-4">
        <input
          value={content}
          onChange={(e) => setContent(e.target.value)}
          placeholder="e.g. Always use TypeScript strict mode and pnpm"
          className="min-w-0 flex-1 rounded-lg border border-white/10 bg-surface-input px-3 py-2 text-sm text-white outline-none focus:border-brand"
        />
        <button type="submit" disabled={!content.trim()}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border-0 bg-brand px-4 py-2 text-xs font-medium text-brand-on hover:bg-brand-hover disabled:opacity-40">
          <Plus className="h-3.5 w-3.5" /> Remember
        </button>
      </form>

      {loading ? <Skeleton /> : memories.length === 0 ? (
        <EmptyState icon={Brain} title="No memories saved" hint="Add preferences above so FlexCrew remembers how you like to work." />
      ) : (
        <div className="divide-y divide-white/[0.06] overflow-hidden rounded-2xl border border-white/10 bg-white/[0.02]">
          {memories.map((m) => (
            <div key={m.id} className="flex items-start justify-between gap-3 px-4 py-3">
              <p className="m-0 text-sm text-white">{m.content}</p>
              <button type="button" aria-label="Delete memory" onClick={() => void remove(m.id)}
                className="shrink-0 cursor-pointer rounded-md border-0 bg-transparent p-1.5 text-subtle hover:bg-red-500/15 hover:text-red-300">
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
