import { formatDateTime } from '@flexcrew/core/utils/dateTime.js';
import { WEEKDAYS } from '../../lib/dataHubScheduleFormat.js';
import { frequencyLabel } from '@flexcrew/core/utils/scheduleFrequency.js';
import { useEffect, useState } from 'react';
import type { ExtractionTemplate } from '@flexcrew/core/types/datahub.js';
import type {
  DataHubSchedule,
  DataHubScheduleInput,
} from '@flexcrew/core/types/datahubSchedule.js';

const fieldClass = 'w-full rounded bg-white/10 border border-white/15 px-3 py-2 text-white focus:outline-none focus:ring-1 focus:ring-indigo-500/50 focus:border-indigo-500/60';
interface Props {
  template: ExtractionTemplate;
  schedule?: DataHubSchedule;
  pending: boolean;
  allowSessionRebind?: boolean;
  sessionName: string;
  onClose(): void;
}
/** Edit the recurring definition separately from run progress, with explicit confirmation before removal. */
export function DataHubScheduleDialog({
  template,
  schedule,
  pending,
  allowSessionRebind = true,
  sessionName,
  onClose,
}: Props) {
  const [form, setForm] = useState<DataHubScheduleInput>({
    templateId: template.id,
    frequency: schedule?.frequency ?? 'daily',
    time: schedule?.time ?? '09:00',
    timezone: schedule?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
    weekday: schedule?.weekday ?? 1,
    keyField: schedule?.keyField ?? '',
    enabled: schedule?.enabled ?? true,
    useCurrentSession: false,
    expectedUpdatedAt: schedule?.updatedAt,
  });
  const [fields, setFields] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  useEffect(() => {
    let active = true;
    void window.agentApi
      .dataHubScheduleFields(template.id)
      .then((fields) => {
        if (active) setFields(fields);
      })
      .catch((error) => {
        if (active) setError(String(error));
      });
    return () => {
      active = false;
    };
  }, [template.id]);
  /** Keep failed settings visible so a validation error never discards a user's choices. */
  const act = async (operation: () => Promise<unknown>, close = false) => {
    setBusy(true);
    setError('');
    try {
      await operation();
      if (close) onClose();
    } catch (error) {
      setError(String(error));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="absolute inset-0 z-50 bg-black/70 flex items-center justify-center p-5">
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="schedule-title"
        className="w-full max-w-lg max-h-full overflow-y-auto rounded-xl border border-white/10 bg-surface-panel p-5 text-sm text-white"
      >
        <h2 id="schedule-title" className="text-lg font-semibold">
          Schedule template runs
        </h2>
        <p className="mt-1 text-indigo-300">{template.name}</p>
        <p className="my-3 text-xs text-gray-400">
          Runs while this desktop app is open. Missed runs are skipped. Unchanged records stay
          quiet; changes, errors, or sign-in requirements appear in Alerts.
        </p>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void act(() => window.agentApi.saveDataHubSchedule(sessionName, form), true);
          }}
          className="space-y-3"
        >
          <label className="block">
            Frequency
            <select
              className={fieldClass}
              value={form.frequency}
              onChange={(e) =>
                setForm({ ...form, frequency: e.target.value as DataHubScheduleInput['frequency'] })
              }
            >
              {(['daily', 'weekdays', 'weekly'] as const).map((frequency) => (
                <option key={frequency} value={frequency}>
                  {frequencyLabel(frequency)}
                </option>
              ))}
            </select>
          </label>
          {form.frequency === 'weekly' && (
            <label className="block">
              Day
              <select
                className={fieldClass}
                value={form.weekday}
                onChange={(e) => setForm({ ...form, weekday: Number(e.target.value) })}
              >
                {WEEKDAYS.map((day, index) => (
                  <option key={day} value={index}>
                    {day}
                  </option>
                ))}
              </select>
            </label>
          )}
          <div className="grid grid-cols-2 gap-3">
            <label>
              Time
              <input
                required
                type="time"
                className={fieldClass}
                value={form.time}
                onChange={(e) => setForm({ ...form, time: e.target.value })}
              />
            </label>
            <label>
              Timezone
              <input
                required
                className={fieldClass}
                value={form.timezone}
                onChange={(e) => setForm({ ...form, timezone: e.target.value })}
                placeholder="Asia/Karachi"
              />
            </label>
          </div>
          <label className="block">
            Unique record identity
            <select
              required
              className={fieldClass}
              value={form.keyField}
              onChange={(e) => setForm({ ...form, keyField: e.target.value })}
            >
              <option value="">Choose a field…</option>
              {fields.map((field) => (
                <option key={field}>{field}</option>
              ))}
            </select>
          </label>
          <p className="text-xs text-gray-400">
            Choose a stable, unique value such as a URL or ID. Missing or duplicate identities fail
            the run. The last successful extraction is the baseline; if none exists, the first run
            establishes it quietly.
          </p>
          <label className="flex gap-2">
            <input
              type="checkbox"
              className="accent-indigo-500"
              checked={form.enabled}
              onChange={(e) => setForm({ ...form, enabled: e.target.checked })}
            />
            Enable recurring runs
          </label>
          {schedule && allowSessionRebind && (
            <label className="flex gap-2">
              <input
                type="checkbox"
              className="accent-indigo-500"
                checked={form.useCurrentSession}
                onChange={(e) => setForm({ ...form, useCurrentSession: e.target.checked })}
              />
              Use this chat's browser login session
            </label>
          )}
          {schedule && (
            <div role="status" className="rounded bg-white/5 p-3 text-xs">
              {pending ? 'Queued / running' : schedule.lastStatus} ·{' '}
              {schedule.lastRunAt
                ? formatDateTime(schedule.lastRunAt, {
                    timeZone: schedule.timezone,
                    showTimeZone: true,
                  })
                : 'Not run yet'}
              <p className="mt-1">{schedule.lastMessage}</p>
              <p className="mt-1 text-gray-400">Run time shown in {schedule.timezone}.</p>
            </div>
          )}
          {error && (
            <p role="alert" className="text-red-300 break-words">
              {error}
            </p>
          )}
          <div className="flex flex-wrap gap-2 pt-2">
            <button
              type="button"
              className="rounded bg-white/10 px-3 py-2"
              disabled={busy}
              onClick={onClose}
            >
              Close
            </button>
            <button
              type="submit"
              className="rounded bg-indigo-500 hover:bg-indigo-600 px-3 py-2 transition-colors"
              disabled={busy || pending}
            >
              {busy ? 'Saving…' : 'Save schedule'}
            </button>
            {schedule && (
              <>
                <button
                  type="button"
                  disabled={busy || pending}
                  className="rounded bg-white/10 px-3 py-2"
                  onClick={() =>
                    void act(() => window.agentApi.runDataHubSchedule(sessionName, schedule.id))
                  }
                >
                  Run now
                </button>
                {pending && (
                  <button
                    type="button"
                    onClick={() =>
                      void act(() =>
                        window.agentApi.cancelDataHubSchedule(sessionName, schedule.id)
                      )
                    }
                  >
                    Cancel run
                  </button>
                )}
                <button
                  type="button"
                  onClick={() =>
                    void act(() =>
                      window.agentApi.openDataHubScheduleBrowser(sessionName, schedule.id)
                    )
                  }
                >
                  Open browser monitor
                </button>
                <button
                  type="button"
                  disabled={busy || pending}
                  className="text-red-300"
                  onClick={() => setConfirm(true)}
                >
                  Remove schedule
                </button>
              </>
            )}
          </div>
        </form>
        {confirm && schedule && (
          <div
            role="alertdialog"
            aria-label="Remove schedule?"
            className="mt-4 border border-red-400/30 rounded p-3"
          >
            <p>Remove this schedule and its alerts? The template and extracted records are kept.</p>
            <div className="mt-3 flex gap-4">
              <button disabled={busy} onClick={() => setConfirm(false)}>
                Keep schedule
              </button>
              <button
                disabled={busy}
                className="text-red-300"
                onClick={() =>
                  void act(
                    () => window.agentApi.deleteDataHubSchedule(sessionName, schedule.id),
                    true
                  )
                }
              >
                Confirm removal
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
