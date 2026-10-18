import { dataHubApi } from '../../lib/dataHubApi.js';
import { useEffect, useState } from 'react';
import type { QualityRules } from '@flexcrew/core/types/datahubQuality.js';
import type { ExtractionTemplate } from '@flexcrew/core/types/datahub.js';

/** Configure deterministic checks independently of selector editing, with revision protection and explicit save. */
export function DataHubQualitySettings({
  id,
  sessionName,
  onSaved,
}: {
  id: string;
  sessionName: string;
  onSaved(template: ExtractionTemplate): void;
}) {
  const [settings, setSettings] = useState<Awaited<
    ReturnType<typeof dataHubApi.getQualitySettings>
  > | null>(null);
  const [rules, setRules] = useState<QualityRules | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    let active = true;
    void dataHubApi
      .getQualitySettings(id)
      .then((value) => {
        if (active) {
          setSettings(value);
          setRules(value.rules);
        }
      })
      .catch((error) => {
        if (active) setError(String(error));
      });
    return () => {
      active = false;
    };
  }, [id]);
  /** Preserve unsaved controls after errors; reload the revision only after the host confirms persistence. */
  const save = async () => {
    if (!rules || !settings) return;
    setBusy(true);
    setError('');
    setSaved(false);
    try {
      const template = await dataHubApi.saveQualitySettings(
        sessionName,
        id,
        rules,
        settings.revision
      );
      const next = await dataHubApi.getQualitySettings(id);
      setSettings(next);
      setRules(next.rules);
      setSaved(true);
      onSaved(template);
    } catch (error) {
      setError(String(error));
    } finally {
      setBusy(false);
    }
  };
  /** Keep field lists unique when toggling checkboxes. */
  const toggle = (key: 'requiredFields' | 'urlFields', field: string, checked: boolean) => {
    if (rules) {
      setSaved(false);
      setRules({
        ...rules,
        [key]: checked
          ? [...new Set([...rules[key], field])]
          : rules[key].filter((value) => value !== field),
      });
    }
  };
  return (
    <section
      aria-label="Field quality settings"
      className="flex-1 min-h-0 overflow-auto p-4 space-y-4 text-xs"
    >
      <h3 className="text-sm font-semibold">Field quality checks</h3>
      <p className="text-subtle-muted">
        Rules apply to future template validation and manual/scheduled runs. Existing run reports
        retain the rules used at execution. Records are never silently removed or rewritten.
      </p>
      {error && (
        <p role="alert" className="text-red-300">
          {error}
        </p>
      )}
      {!rules && <p>Loading rules…</p>}
      {rules && (
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <label className="flex gap-2">
            <input
              aria-label="Enable quality checks"
              type="checkbox"
              checked={rules.enabled}
              onChange={(event) => {
                setSaved(false);
                setRules({ ...rules, enabled: event.target.checked });
              }}
            />
            Enable quality checks
          </label>
          <fieldset disabled={busy || !rules.enabled} className="space-y-4 disabled:opacity-50">
            <label className="block">
              When a check fails
              <select
                aria-label="Quality failure behavior"
                className="block mt-1 rounded border border-white/10 bg-surface-hover p-2"
                value={rules.onFailure}
                onChange={(event) =>
                  setRules({ ...rules, onFailure: event.target.value as 'warn' | 'block' })
                }
              >
                <option value="block">Block run — preserve previous successful records</option>
                <option value="warn">Save all rows with warnings</option>
              </select>
            </label>
            <p className="text-subtle-muted">
              Required fields reject nulls, blank text, and empty containers. Zero and false are
              valid. URL checks validate syntax without contacting the website. Optional empty URL
              fields are skipped; mark them required to reject blanks.
            </p>
            <table className="w-full text-left">
              <thead>
                <tr>
                  <th className="p-2">Field</th>
                  <th className="p-2">Required</th>
                  <th className="p-2">HTTP(S) URL</th>
                </tr>
              </thead>
              <tbody>
                {settings?.fields.map((field) => (
                  <tr key={field} className="border-t border-white/10">
                    <th className="p-2 break-all">{field}</th>
                    <td className="p-2">
                      <input
                        aria-label={`Require ${field}`}
                        type="checkbox"
                        checked={rules.requiredFields.includes(field)}
                        onChange={(e) => toggle('requiredFields', field, e.target.checked)}
                      />
                    </td>
                    <td className="p-2">
                      <input
                        aria-label={`Validate URL ${field}`}
                        type="checkbox"
                        checked={rules.urlFields.includes(field)}
                        onChange={(e) => toggle('urlFields', field, e.target.checked)}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <label className="flex gap-2">
              <input
                type="checkbox"
                checked={rules.allowRelativeUrls}
                onChange={(e) => setRules({ ...rules, allowRelativeUrls: e.target.checked })}
              />
              Allow relative links resolved against the template source URL
            </label>
            <label className="flex gap-2">
              <input
                aria-label="Detect duplicate rows"
                type="checkbox"
                checked={rules.detectDuplicates}
                onChange={(e) => setRules({ ...rules, detectDuplicates: e.target.checked })}
              />
              Flag duplicate whole rows (all fields must match)
            </label>
            <div className="flex flex-wrap gap-4">
              {(['minRows', 'maxRows'] as const).map((key) => (
                <label key={key}>
                  {key === 'minRows' ? 'Minimum rows' : 'Maximum rows'}
                  <input
                    aria-label={key === 'minRows' ? 'Minimum rows' : 'Maximum rows'}
                    type="number"
                    min={0}
                    step={1}
                    max={2147483647}
                    className="block mt-1 rounded border border-white/10 bg-surface-hover p-2"
                    placeholder="No limit"
                    value={rules[key] ?? ''}
                    onChange={(e) =>
                      setRules({
                        ...rules,
                        [key]: e.target.value === '' ? undefined : Number(e.target.value),
                      })
                    }
                  />
                </label>
              ))}
            </div>
          </fieldset>
          <p className="text-subtle-muted">
            Empty extractions remain failures even if minimum rows is zero. Scheduled identity
            checks still require non-empty, unique identities.
          </p>
          <button
            disabled={busy}
            className="rounded bg-indigo-500/25 px-3 py-2 text-indigo-200 disabled:opacity-50"
          >
            {busy ? 'Saving…' : 'Save quality rules'}
          </button>
          {saved && (
            <p role="status" className="text-emerald-300">
              Quality rules saved. They apply to the next run.
            </p>
          )}
        </form>
      )}
    </section>
  );
}
