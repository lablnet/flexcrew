import { randomUUID } from 'node:crypto';
import {
  DataHubScheduleInputSchema,
  type DataHubSchedule,
  type DataHubScheduleAlert,
} from '../../../types/datahubSchedule.js';
import type { StepWrightStep } from '../../../types/datahub.js';
import type { DatasetStore } from '../datasetStore.js';
import { compareScheduledRecords } from './comparison.js';

/** Return declared extraction columns, including linked-page fields, without executing the template. */
export function templateScheduleFields(store: DatasetStore, templateId: string): string[] {
  const template = store.getTemplate(templateId);
  if (!template) throw new Error('Saved template not found.');
  const keys = new Set(Object.keys(template.schema));
  const visit = (steps: StepWrightStep[]) => {
    for (const step of steps) {
      if (step.action === 'data' && step.key) keys.add(step.key);
      if (step.subSteps) visit(step.subSteps);
    }
  };
  for (const tab of template.templates) {
    visit(tab.initSteps);
    visit(tab.perPageSteps);
    visit(tab.steps ?? []);
  }
  return [...keys];
}
/** Create or update a local schedule with an explicit record identity and an existing successful baseline when available. */
export function saveDataHubSchedule(
  store: DatasetStore,
  sessionName: string,
  input: unknown
): DataHubSchedule {
  const parsed = DataHubScheduleInputSchema.safeParse(input);
  if (!parsed.success)
    throw new Error(parsed.error.issues[0]?.message ?? 'Invalid schedule settings.');
  const settings = parsed.data;
  return store.transaction(() => {
    const template = store.getTemplate(settings.templateId);
    if (!template) throw new Error('Saved template not found.');
    const previous = store.schedules.forTemplate(template.id);
    if (previous?.activeToken)
      throw new Error('Cancel or finish the active scheduled run before editing this schedule.');
    if (previous && settings.expectedUpdatedAt !== previous.updatedAt)
      throw new Error('This schedule changed. Reopen its settings before saving.');
    if (!templateScheduleFields(store, template.id).includes(settings.keyField))
      throw new Error('Choose an identity field from this template.');
    const dataset = previous?.datasetId
      ? store.getDataset(previous.datasetId)
      : store.findDatasetByTemplate(template.id);
    const reset = !previous || previous.keyField !== settings.keyField || !previous.baselineRunId;
    const baseline =
      reset && dataset
        ? store.getRuns(dataset.id).find((run) => run.status === 'completed')
        : undefined;
    if (baseline && dataset) {
      const rows = store.getAllItems(dataset.id, baseline.id).map((item) => item.data);
      compareScheduledRecords(rows, rows, settings.keyField);
    }
    const now = new Date(
      Math.max(Date.now(), previous ? Date.parse(previous.updatedAt) + 1 : 0)
    ).toISOString();
    const next: DataHubSchedule = {
      ...previous,
      id: previous?.id ?? 'schedule-' + randomUUID(),
      templateId: template.id,
      name: template.name,
      sessionName: !previous || settings.useCurrentSession ? sessionName : previous.sessionName,
      frequency: settings.frequency,
      time: settings.time,
      timezone: settings.timezone,
      weekday: settings.weekday,
      keyField: settings.keyField,
      enabled: settings.enabled,
      datasetId: dataset?.id,
      baselineRunId: reset ? baseline?.id : previous?.baselineRunId,
      lastStatus: previous?.lastStatus ?? 'idle',
      lastErrorHash: reset ? undefined : previous?.lastErrorHash,
      createdAt: previous?.createdAt ?? now,
      updatedAt: now,
    };
    store.schedules.put(next);
    return store.schedules.get(next.id)!;
  });
}
/** Resolve an alert's retained run pair and return a bounded detail preview with complete counts. */
export function scheduledAlertChanges(store: DatasetStore, alertId: string) {
  const alert = store.schedules.alert(alertId);
  if (
    !alert ||
    alert.kind !== 'changes' ||
    !alert.datasetId ||
    !alert.runId ||
    !alert.baselineRunId ||
    !alert.keyField
  )
    throw new Error('This alert has no record comparison.');
  if (!store.getDataset(alert.datasetId))
    throw new Error('This dataset was deleted. The original change counts remain in the alert.');
  const runs = store.getRuns(alert.datasetId);
  if (
    !runs.some((run) => run.id === alert.runId && run.status === 'completed') ||
    !runs.some((run) => run.id === alert.baselineRunId && run.status === 'completed')
  )
    throw new Error('The comparison runs are no longer available.');
  const changes = compareScheduledRecords(
    store.getAllItems(alert.datasetId, alert.baselineRunId).map((item) => item.data),
    store.getAllItems(alert.datasetId, alert.runId).map((item) => item.data),
    alert.keyField
  );
  return {
    ...changes,
    added: changes.added.slice(0, 100),
    removed: changes.removed.slice(0, 100),
    updated: changes.updated.slice(0, 100),
  };
}
/** Build an inbox event with metadata from the schedule that caused it. */
export function scheduleAlert(
  schedule: DataHubSchedule,
  kind: DataHubScheduleAlert['kind'],
  message: string,
  extra: Partial<DataHubScheduleAlert> = {}
): DataHubScheduleAlert {
  return {
    id: 'alert-' + randomUUID(),
    scheduleId: schedule.id,
    templateId: schedule.templateId,
    name: schedule.name,
    kind,
    message,
    createdAt: new Date().toISOString(),
    ...extra,
  };
}
