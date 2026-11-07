import { useEffect, useState, type FormEvent } from 'react';
import { Check, Settings2 } from 'lucide-react';
import { InlineError, Skeleton } from '@flexcrew/ui';
import { useApi } from '../../hooks/useApi.js';
import { useUsageToday } from '../../hooks/useUsageToday.js';
import { useApprovalRules } from '../../hooks/useApprovalRules.js';
import { APPROVAL_MODES, approvalRuleLabel } from '../../lib/approvalRules.js';
import type { UserPreferences } from '../../lib/types.js';
import { errorMessage, useLoader } from '../../hooks/useAsync.js';

/** Settings → Agent & generation: Postgres-backed custom system prompt, max tool steps, and privacy defaults. */
export function PreferencesSection() {
  const api = useApi();
  const rules = useApprovalRules();
  const usage = useUsageToday();
  const { data, loading, error } = useLoader(() => api.getPreferences(), [api]);
  const [systemPrompt, setSystemPrompt] = useState('');
  const [maxSteps, setMaxSteps] = useState(12);
  const [autoTitleEnabled, setAutoTitleEnabled] = useState(true);
  const [approvalMode, setApprovalMode] = useState<UserPreferences['approvalMode']>('ask');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    if (!data) return;
    setSystemPrompt(data.systemPrompt);
    setMaxSteps(data.maxSteps);
    setAutoTitleEnabled(data.autoTitleEnabled);
    setApprovalMode(data.approvalMode);
  }, [data]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaved(false);
    setSaveError(null);
    try {
      await api.savePreferences({ systemPrompt, maxSteps, autoTitleEnabled, approvalMode });
      setSaved(true);
    } catch (err) {
      setSaveError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-start gap-4">
        <div className="rounded-2xl bg-brand/10 p-3 ring-1 ring-brand/20">
          <Settings2 className="h-6 w-6 text-brand-lighter" />
        </div>
        <div>
          <h2 className="m-0 text-xl font-semibold text-white">Agent & generation</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Customize default instructions and tool-step budgets applied to every web run.
          </p>
        </div>
      </div>

      {(saveError ?? error) && <InlineError message={(saveError ?? error)!} />}

      {loading ? <Skeleton /> : (
        <form onSubmit={(e) => void submit(e)} className="space-y-4 rounded-2xl border border-white/10 bg-white/[0.02] p-5">
          <label className="block space-y-1.5">
            <span className="text-sm font-medium text-white">Custom system instructions</span>
            <textarea
              rows={5}
              value={systemPrompt}
              onChange={(e) => { setSystemPrompt(e.target.value); setSaved(false); }}
              placeholder="Optional instructions appended to the system prompt on every turn…"
              className="w-full rounded-lg border border-white/10 bg-surface-input p-3 text-sm text-white outline-none focus:border-brand"
            />
          </label>

          <label className="flex items-center justify-between gap-4 py-1">
            <span className="text-sm font-medium text-white">
              Max agent tool steps per turn
              <span className="block text-xs font-normal text-muted-foreground">Current: {maxSteps} steps (1–50)</span>
            </span>
            <input type="range" min={1} max={50} value={maxSteps} onChange={(e) => { setMaxSteps(Number(e.target.value)); setSaved(false); }} className="w-40 accent-brand" />
          </label>

          <label className="flex cursor-pointer items-center justify-between gap-4 py-1">
            <span className="text-sm font-medium text-white">
              Auto-name new chats
              <span className="block text-xs font-normal text-muted-foreground">Automatically generate a short title from the first turn.</span>
            </span>
            <input type="checkbox" checked={autoTitleEnabled} onChange={(e) => { setAutoTitleEnabled(e.target.checked); setSaved(false); }} className="h-4 w-4 accent-brand" />
          </label>

          <label className="flex items-center justify-between gap-3 rounded-lg border border-white/10 bg-white/[0.02] px-3 py-2.5 text-sm text-white">
            <span>
              Approvals
              <span className="block text-xs font-normal text-muted-foreground">{APPROVAL_MODES.find((m) => m.value === approvalMode)?.hint}</span>
            </span>
            <select aria-label="Approvals" value={approvalMode} onChange={(e) => { setApprovalMode(e.target.value as UserPreferences['approvalMode']); setSaved(false); }}
              className="rounded-lg border border-white/10 bg-surface-input px-2 py-1.5 text-xs text-white outline-none">
              {APPROVAL_MODES.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
            </select>
          </label>

          {usage && <p className="m-0 text-xs text-subtle-light" aria-label="Token use today">{usage}</p>}

          {rules.tools.length > 0 && (
            <div className="rounded-lg border border-white/10 bg-white/[0.02] px-3 py-2.5 text-sm text-white">
              <p className="m-0 font-medium">Always allowed</p>
              <ul className="m-0 mt-1.5 list-none space-y-1 p-0">
                {rules.tools.map((tool) => (
                  <li key={tool} className="flex items-center justify-between gap-3 text-xs text-subtle-light">
                    <span>{approvalRuleLabel(tool)}</span>
                    <button type="button" onClick={() => void rules.remove(tool)} className="cursor-pointer border-0 bg-transparent text-red-300 hover:text-red-200">Ask again</button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="flex items-center gap-3 pt-2">
            <button type="submit" disabled={saving}
              className="cursor-pointer rounded-lg border-0 bg-brand px-4 py-2 text-xs font-medium text-brand-on hover:bg-brand-hover disabled:opacity-40">
              {saving ? 'Saving…' : 'Save preferences'}
            </button>
            {saved && <span className="inline-flex items-center gap-1 text-xs text-emerald-400"><Check className="h-3.5 w-3.5" /> Saved</span>}
          </div>
        </form>
      )}
    </div>
  );
}
