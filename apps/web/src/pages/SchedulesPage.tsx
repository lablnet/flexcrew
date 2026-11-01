import { useState, type FormEvent } from 'react';
import { Clock, History, Play, Plus, Trash2, Webhook } from 'lucide-react';
import { EmptyState, InlineError, PageHeader, Skeleton } from '@flexcrew/ui';
import { useApi } from '../hooks/useApi.js';
import { useSchedules } from '../hooks/useSchedules.js';

interface RunLog { id: string; status: string; output: string; webhookStatus: number | null; startedAt: string; finishedAt: string }

/** Web Scheduled Tasks: Postgres-backed recurring schedules with on-demand SSRF-guarded webhook dispatch. */
export function SchedulesPage() {
  const api = useApi();
  const store = useSchedules();
  const [name, setName] = useState('');
  const [cron, setCron] = useState('0 9 * * 1-5');
  const [prompt, setPrompt] = useState('');
  const [webhookUrl, setWebhookUrl] = useState('');
  const [model, setModel] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [logs, setLogs] = useState<Record<string, RunLog[]>>({});

  const toggleHistory = async (id: string) => {
    if (expandedId === id) { setExpandedId(null); return; }
    setExpandedId(id);
    const runs = await api.listScheduleRuns(id).catch(() => []);
    setLogs((prev) => ({ ...prev, [id]: runs }));
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !prompt.trim()) return;
    void store.add({ name, cron, prompt, webhookUrl, model });
    setName('');
    setPrompt('');
    setWebhookUrl('');
    setModel('');
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
      <PageHeader
        variant="pane"
        icon={Clock}
        title="Scheduled tasks"
        subtitle="Automate recurring prompts with cron schedules and optional Slack/Discord/n8n webhook alerts"
      />

      <div className="mx-auto w-full max-w-4xl space-y-6 p-6">
        {store.error && <InlineError message={store.error} />}
        <form onSubmit={submit} className="space-y-3 rounded-2xl border border-white/10 bg-white/[0.02] p-5">
          <h2 className="m-0 text-sm font-semibold text-white">Create schedule</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Schedule name (e.g. Daily briefing)"
              className="rounded-lg border border-white/10 bg-surface-input px-3 py-2 text-sm text-white outline-none focus:border-brand" />
            <input value={cron} onChange={(e) => setCron(e.target.value)} placeholder="Cron (e.g. 0 9 * * 1-5)"
              className="rounded-lg border border-white/10 bg-surface-input px-3 py-2 font-mono text-sm text-white outline-none focus:border-brand" />
          </div>
          <textarea value={prompt} onChange={(e) => setPrompt(e.target.value)} rows={3} placeholder="Prompt to run on schedule..."
            className="w-full rounded-lg border border-white/10 bg-surface-input px-3 py-2 text-sm text-white outline-none focus:border-brand" />
          <input value={model} onChange={(e) => setModel(e.target.value)} placeholder="Optional model as provider:model (e.g. openai:gpt-4o-mini). Empty uses your first saved key."
            className="w-full rounded-lg border border-white/10 bg-surface-input px-3 py-2 text-xs text-white outline-none focus:border-brand" />
          <input value={webhookUrl} onChange={(e) => setWebhookUrl(e.target.value)} placeholder="Optional HTTP POST Webhook URL (Slack, Discord, Zapier, n8n)"
            className="w-full rounded-lg border border-white/10 bg-surface-input px-3 py-2 text-xs text-white outline-none focus:border-brand" />
          <button type="submit" disabled={!name.trim() || !prompt.trim()}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border-0 bg-brand px-4 py-2 text-xs font-medium text-brand-on hover:bg-brand-hover disabled:opacity-40">
            <Plus className="h-3.5 w-3.5" /> Add schedule
          </button>
        </form>

        {store.loading ? (
          <Skeleton />
        ) : store.schedules.length === 0 ? (
          <EmptyState icon={Clock} title="No scheduled tasks yet" hint="Create a recurring prompt above to automate daily checks or summaries." />
        ) : (
          <div className="divide-y divide-white/[0.06] overflow-hidden rounded-2xl border border-white/10 bg-white/[0.02]">
            {store.schedules.map((item) => (
              <div key={item.id} className="flex items-start justify-between gap-4 p-4">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-medium text-white">{item.name}</span>
                    <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-2xs text-subtle">{item.cron}</span>
                    {item.webhookUrl && (
                      <span className="inline-flex items-center gap-1 rounded bg-brand/15 px-1.5 py-0.5 text-2xs text-brand-lighter">
                        <Webhook className="h-3 w-3" /> Webhook
                      </span>
                    )}
                    {item.lastRunAt && (
                      <span className="text-2xs text-subtle-dim">Last run {new Date(item.lastRunAt).toLocaleString()}</span>
                    )}
                  </div>
                  <p className="m-0 mt-1 text-xs text-subtle">{item.prompt}</p>
                  {expandedId === item.id && (
                    <div className="mt-3 space-y-2 border-t border-white/[0.06] pt-2.5">
                      {(logs[item.id] ?? []).length === 0 ? (
                        <p className="m-0 text-2xs text-subtle-dim">No recorded runs yet. Click Run to trigger one now.</p>
                      ) : (
                        (logs[item.id] ?? []).map((r) => (
                          <div key={r.id} className="rounded-lg border border-white/10 bg-surface-code p-2.5 text-xs">
                            <div className="flex items-center justify-between gap-2 text-2xs text-subtle-dim">
                              <span className={r.status === 'completed' ? 'text-emerald-400' : 'text-red-400'}>{r.status}</span>
                              <span>{new Date(r.startedAt).toLocaleString()}{r.webhookStatus !== null ? ` · Webhook HTTP ${r.webhookStatus}` : ''}</span>
                            </div>
                            <p className="m-0 mt-1 whitespace-pre-wrap text-subtle-light">{r.output}</p>
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <button type="button" onClick={() => void toggleHistory(item.id)}
                    title="Run history" aria-label={`View history for ${item.name}`}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-white/10 bg-white/5 px-2 py-1 text-xs text-subtle-light hover:bg-white/10 hover:text-white">
                    <History className="h-3 w-3" /> History
                  </button>
                  <button type="button" disabled={store.runningId === item.id} onClick={() => void store.runNow(item.id).then(() => { if (expandedId === item.id) void api.listScheduleRuns(item.id).then((runs) => setLogs((prev) => ({ ...prev, [item.id]: runs }))); })}
                    title="Run now" aria-label={`Run ${item.name} now`}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-white/10 bg-white/5 px-2 py-1 text-xs text-white hover:bg-white/10 disabled:opacity-40">
                    <Play className="h-3 w-3" /> {store.runningId === item.id ? 'Running…' : 'Run'}
                  </button>
                  <input type="checkbox" aria-label={`Enable ${item.name}`} checked={item.enabled} onChange={() => void store.toggle(item.id, item.enabled)} className="h-4 w-4 accent-brand" />
                  <button type="button" aria-label={`Delete ${item.name}`} onClick={() => void store.remove(item.id)}
                    className="cursor-pointer rounded-md border-0 bg-transparent p-1.5 text-subtle hover:bg-red-500/15 hover:text-red-300">
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
