import { ipcRenderer } from 'electron';
import type { DataHubBrowserState } from '@flexcrew/core/types/datahubBrowser.js';
import type { DataHubMonitorCompletion } from '../shared/types/datahubMonitor.js';
let phase: 'idle' | 'running' | 'finished' = 'idle';
/** Write host data as text so extracted website values never become executable markup. */
function label(id: string, value: string): void {
  const element = document.getElementById(id);
  if (element) element.textContent = value;
}
/** Show only controls that make sense for the current lifecycle phase. */
function actions(visible: string[]): void {
  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-action]')) {
    button.hidden = !visible.includes(button.dataset.action!);
    button.disabled = false;
  }
}
window.addEventListener('DOMContentLoaded', () => {
  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-action]'))
    button.addEventListener('click', () =>
      ipcRenderer.send('datahub:monitor-control', button.dataset.action)
    );
});
ipcRenderer.on('datahub:monitor-idle', (_event, name: string) => {
  phase = 'idle';
  label('status', 'Ready · ' + name);
  label('detail', 'Opening this monitor does not start extraction.');
  actions(['run', 'close']);
});
ipcRenderer.on('datahub:monitor-start', () => {
  phase = 'running';
  document.body.dataset.phase = 'running';
  document.getElementById('idle')!.hidden = true;
  document.getElementById('records')!.hidden = true;
  label('status', 'Running template…');
  label('detail', 'Records are saved only after successful extraction.');
  label('hint', 'Closing this window stops the active run.');
  actions(['cancel-run', 'close']);
});
ipcRenderer.on('datahub:browser-state', (_event, state: DataHubBrowserState) => {
  if (phase !== 'running') return;
  label(
    'status',
    state.handoff?.message || state.execution?.message || state.error || 'Running template…'
  );
  if (state.handoff)
    label('detail', 'Complete sign-in in the browser, then choose Continue after sign-in.');
  actions(state.handoff ? ['resume', 'cancel-run', 'close'] : ['cancel-run', 'close']);
});
ipcRenderer.on('datahub:monitor-complete', (_event, result: DataHubMonitorCompletion) => {
  phase = 'finished';
  document.body.dataset.phase = result.qualityWarning ? 'warning' : result.status;
  label(
    'status',
    result.status === 'success'
      ? `Completed · ${result.rowCount} records · ${((result.durationMs ?? 0) / 1000).toFixed(1)}s`
      : result.status === 'cancelled'
        ? 'Run cancelled'
        : 'Run failed'
  );
  label(
    'detail',
    result.message +
      (result.counts
        ? ` · ${result.counts.added} added · ${result.counts.removed} removed · ${result.counts.updated} updated`
        : '')
  );
  label('hint', 'Results stay available until you close this window.');
  actions(
    result.status === 'success'
      ? ['results', 'close']
      : result.status === 'error'
        ? ['retry', 'close']
        : ['run', 'close']
  );
});
/** Preserve handoff controls after a rejected early continuation or a failed host action. */
ipcRenderer.on('datahub:monitor-error', (_event, message: string) => {
  label('detail', message);
});
/** Render a bounded preview of the exact completed run; full records remain in persistent DataHub storage. */
ipcRenderer.on(
  'datahub:monitor-records',
  (_event, data: { rows: Record<string, unknown>[]; total: number }) => {
    const keys = [...new Set(data.rows.flatMap((row) => Object.keys(row)))];
    const head = document.createElement('tr');
    for (const key of keys) {
      const cell = document.createElement('th');
      cell.textContent = key;
      head.append(cell);
    }
    document.getElementById('columns')!.replaceChildren(head);
    const rows = data.rows.map((row) => {
      const tr = document.createElement('tr');
      for (const key of keys) {
        const td = document.createElement('td');
        const value = row[key];
        td.textContent =
          value == null ? '' : typeof value === 'object' ? JSON.stringify(value) : String(value);
        tr.append(td);
      }
      return tr;
    });
    document.getElementById('rows')!.replaceChildren(...rows);
    label(
      'record-caption',
      `${data.rows.length} of ${data.total} records shown. Full records are saved in DataHub.`
    );
    document.getElementById('records')!.hidden = false;
    document.getElementById('idle')!.hidden = true;
    actions(['page', 'close']);
  }
);
ipcRenderer.on('datahub:monitor-page', () => {
  document.getElementById('records')!.hidden = true;
  actions(['results', 'close']);
});
