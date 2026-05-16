import { registerDataHubScheduleHandlers } from '../src/main/ipc/datahubScheduleHandlers.js';
import { assertApplicationSender } from '../src/main/ipcSecurity.js';
import cron from 'node-cron';
import { serveWorkflowFixture } from './datahub-browser-workflow-smoke.js';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { ipcMain, BrowserWindow, type WebContentsView } from 'electron';
import { DataHubScheduleRunner } from '../src/main/datahub/scheduleRunner.js';
import type { DataHubBrowserService } from '../src/main/browser/datahubBrowser.js';
import { getDatasetStore } from '@flexcrew/core/services/datahub/datasetStore.js';
import type { DataHubScheduleAlert } from '@flexcrew/core/types/datahubSchedule.js';

/** Exercise actual native replay, monitor preload isolation, persistence and alert comparison against a changing local site. */
export async function verifyScheduledRuns(
  window: BrowserWindow,
  browser: DataHubBrowserService
): Promise<void> {
  let names = ['Alpha', 'Beta'];
  const server = createServer((_req, res) => {
    if (_req.url === '/never') return;
    if (serveWorkflowFixture(_req, res)) return;
    res.setHeader('Content-Type', 'text/html');
    res.end(
      '<!doctype html><title>Schedule fixture</title>' +
        names.map((name) => `<article><h2>${name}</h2></article>`).join('')
    );
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const store = getDatasetStore();
  const notifications: DataHubScheduleAlert[] = [];
  const runner = new DataHubScheduleRunner(store, {
    preloadPath: fileURLToPath(new URL('../preload/datahubMonitor.mjs', import.meta.url)),
    notify: (alert) => notifications.push(alert),
  });
  const channels: string[] = [];
  registerDataHubScheduleHandlers(
    (channel, handler) => {
      channels.push(channel);
      ipcMain.handle(channel, (event, ...args) => {
        assertApplicationSender(event);
        return handler(event, ...args);
      });
    },
    () => ({ agentMode: 'cowork', sessionName: 'another-active-chat' }),
    () => runner
  );
  try {
    await browser.command('chat-a', { action: 'navigate', url: url + '/interactive' });
    const initial = browser.state('chat-a').url;
    store.saveTemplate({
      id: 'schedule-test',
      name: 'Scheduled companies',
      sourceUrl: url,
      templates: [
        {
          tab: 'companies',
          initSteps: [],
          perPageSteps: [
            { id: 'name', action: 'data', object_type: 'css', object: 'article h2', key: 'name' },
          ],
        },
      ],
      schema: { name: 'string' },
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    const schedule = runner.save('chat-a', {
      templateId: 'schedule-test',
      frequency: 'daily',
      time: '09:00',
      timezone: 'UTC',
      weekday: 1,
      keyField: 'name',
      enabled: false,
    });
    // Exercise the real application preload/IPC while the source DataHub chat is inactive.
    await window.webContents.executeJavaScript(
      `window.agentApi.openDataHubScheduleBrowser('different-chat',${JSON.stringify(schedule.id)})`
    );
    const idleMonitor = BrowserWindow.getAllWindows().find((item) => item !== window)!;
    assert(idleMonitor.isVisible(), 'Open monitor must work before the first run');
    assert.equal(store.listDatasets().length, 0, 'Opening a monitor must not execute extraction');
    assert.equal(
      await idleMonitor.webContents.executeJavaScript(
        'document.querySelector("[data-action=resume]").hidden'
      ),
      true
    );
    assert.equal(
      await idleMonitor.webContents.executeJavaScript(
        'document.querySelector("[data-action=cancel-run]").hidden'
      ),
      true
    );

    const accepted = await window.webContents.executeJavaScript(
      `window.agentApi.runDataHubSchedule('different-chat',${JSON.stringify(schedule.id)})`
    );
    assert.equal(accepted.queued, true);
    const deadline = Date.now() + 10000;
    while (store.schedules.get(schedule.id)?.lastStatus !== 'baseline') {
      assert(Date.now() < deadline, JSON.stringify(runner.state()));
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    idleMonitor.hide();
    await window.webContents.executeJavaScript(
      `window.agentApi.openDataHubScheduleBrowser('different-chat',${JSON.stringify(schedule.id)})`
    );
    assert(idleMonitor.isVisible(), 'Reopen the completed monitor from the global schedule page');

    assert.equal(notifications.length, 0);
    assert.equal((await runner.enqueue(schedule.id))?.status, 'unchanged');
    names = ['Beta', 'Gamma'];
    assert.equal((await runner.enqueue(schedule.id))?.status, 'changed');
    assert.equal(notifications.length, 1);
    assert.deepEqual(notifications[0].counts, { added: 1, removed: 1, updated: 0 });
    assert.equal(
      browser.state('chat-a').url,
      initial,
      'Scheduled extraction must not navigate the interactive tab'
    );
    assert.equal(
      store.listDatasets().filter((dataset) => dataset.templateId === 'schedule-test').length,
      1
    );
    assert.equal(
      store.listTemplates().filter((template) => template.id === 'schedule-test').length,
      1
    );
    const monitor = BrowserWindow.getAllWindows().find((item) => item !== window)!;
    assert(monitor, 'Retain the scheduled run monitor');
    assert.equal(
      await monitor.webContents.executeJavaScript('typeof window.agentApi+":"+typeof require'),
      'undefined:undefined'
    );
    const remote = monitor.contentView.children[0] as WebContentsView;
    assert.equal(
      await remote.webContents.executeJavaScript('typeof window.agentApi+":"+typeof require'),
      'undefined:undefined'
    );
    assert.equal(
      await monitor.webContents.executeJavaScript(
        'document.querySelector("#status").textContent.includes("Completed")'
      ),
      true
    );
    assert(monitor.isVisible(), 'Manual results stay visible');
    assert.equal(
      await monitor.webContents.executeJavaScript('document.body.dataset.phase'),
      'success'
    );
    assert.match(
      await monitor.webContents.executeJavaScript('document.querySelector("#detail").textContent'),
      /1 added.*1 removed/
    );
    await monitor.webContents.executeJavaScript(
      'document.querySelector("[data-action=results]").click()'
    );
    await new Promise((resolve) => setTimeout(resolve, 100));
    assert.equal(remote.getVisible(), false, 'Results replace the native page');
    assert.match(
      await monitor.webContents.executeJavaScript('document.querySelector("#rows").textContent'),
      /Gamma/
    );
    await monitor.webContents.executeJavaScript(
      'document.querySelector("[data-action=page]").click()'
    );
    await new Promise((resolve) => setTimeout(resolve, 100));
    assert.equal(remote.getVisible(), true);
    const baseline = store.schedules.get(schedule.id)!.baselineRunId;
    names = [];
    assert.equal((await runner.enqueue(schedule.id))?.status, 'error');
    assert.equal(store.schedules.get(schedule.id)?.baselineRunId, baseline);
    assert.equal(notifications.length, 2);
    await runner.enqueue(schedule.id);
    assert.equal(notifications.length, 2, 'Do not repeatedly notify the same persistent failure');
    assert.equal(store.schedules.unreadCount(), 2);
    assert.equal(
      await monitor.webContents.executeJavaScript('document.body.dataset.phase'),
      'error'
    );
    assert.equal(
      await monitor.webContents.executeJavaScript(
        'document.querySelector("[data-action=retry]").hidden'
      ),
      false
    );
    names = ['Beta', 'Gamma'];
    const beforeRetry = store.schedules.get(schedule.id)!.lastRunId;
    await monitor.webContents.executeJavaScript(
      'document.querySelector("[data-action=retry]").click()'
    );
    const retryDeadline = Date.now() + 5000;
    while (
      store.schedules.get(schedule.id)?.lastStatus !== 'unchanged' ||
      store.schedules.get(schedule.id)?.lastRunId === beforeRetry
    ) {
      assert(Date.now() < retryDeadline, 'Retry must execute the saved template');
      await new Promise((resolve) => setTimeout(resolve, 25));
    }

    // A protected page must retain its run while the human signs in through the monitor.
    store.saveTemplate({
      ...store.getTemplate('schedule-test')!,
      id: 'protected-test',
      sourceUrl: url + '/protected',
    });
    const protectedSchedule = runner.save('auth-chat', {
      templateId: 'protected-test',
      frequency: 'daily',
      time: '09:00',
      timezone: 'UTC',
      keyField: 'name',
      enabled: false,
    });
    const protectedRun = runner.enqueue(protectedSchedule.id);
    const until = async (test: () => boolean | Promise<boolean>) => {
      const deadline = Date.now() + 5000;
      while (!(await test())) {
        assert(Date.now() < deadline, 'Timed out waiting for scheduled handoff');
        await new Promise((resolve) => setTimeout(resolve, 25));
      }
    };
    await until(() => store.schedules.get(protectedSchedule.id)?.lastStatus === 'waiting');
    const authWindow = BrowserWindow.getAllWindows().find(
      (item) => item !== window && item !== monitor
    )!;
    const authView = authWindow.contentView.children[0] as WebContentsView;
    assert.equal(notifications.at(-1)?.kind, 'attention');
    await authWindow.webContents.executeJavaScript(
      'document.querySelector("[data-action=resume]").click()'
    );
    await until(async () =>
      String(
        await authWindow.webContents.executeJavaScript(
          'document.querySelector("#detail").textContent'
        )
      ).includes('still visible')
    );
    assert.equal(
      await authWindow.webContents.executeJavaScript(
        'document.querySelector("[data-action=resume]").disabled'
      ),
      false
    );
    await authView.webContents.executeJavaScript('document.querySelector("form").requestSubmit()');
    await until(
      () =>
        authView.webContents.getURL().endsWith('/protected') &&
        !authView.webContents.isLoadingMainFrame()
    );
    await authWindow.webContents.executeJavaScript(
      'document.querySelector("[data-action=resume]").click()'
    );
    assert.equal((await protectedRun)?.status, 'baseline');
    assert.equal(store.schedules.get(protectedSchedule.id)?.lastStatus, 'baseline');
    // Trigger the actual registered cron callback twice; its queue must collapse duplicates.
    names = ['Beta', 'Gamma'];
    const previous = store.schedules.get(schedule.id)!;
    const taskCount = cron.getTasks().size;
    runner.save('chat-a', {
      ...previous,
      time: `${String((new Date().getUTCHours() + 12) % 24).padStart(2, '0')}:00`,
      enabled: true,
      expectedUpdatedAt: previous.updatedAt,
    });
    assert.equal(cron.getTasks().size, taskCount + 1);
    const job = [...cron.getTasks().values()].at(-1)! as unknown as { now(): void };
    const runsBefore = store.getRuns(previous.datasetId!).length;
    job.now();
    job.now();
    await until(() => !runner.state().pendingIds.includes(schedule.id));
    assert.equal(store.getRuns(previous.datasetId!).length, runsBefore + 1);
    assert.equal(store.schedules.get(schedule.id)?.lastStatus, 'unchanged');
    assert.equal(monitor.isVisible(), false, 'Automatic success hides the monitor');
    names = [];
    assert.equal((await runner.enqueue(schedule.id, 'automatic-failure'))?.status, 'error');
    assert.equal(monitor.isVisible(), true, 'Automatic errors keep the monitor open');
    names = ['Beta', 'Gamma'];
    const enabled = store.schedules.get(schedule.id)!;
    runner.save('chat-a', { ...enabled, enabled: false, expectedUpdatedAt: enabled.updatedAt });
    assert.equal(cron.getTasks().size, taskCount, 'Remove stopped timer registry entries');
    store.saveTemplate({
      ...store.getTemplate('schedule-test')!,
      id: 'cancel-test',
      sourceUrl: url + '/never',
    });
    const cancelled = runner.save('cancel-chat', {
      templateId: 'cancel-test',
      frequency: 'daily',
      time: '09:00',
      timezone: 'UTC',
      keyField: 'name',
      enabled: false,
    });
    const pending = runner.enqueue(cancelled.id);
    await until(() => !!store.schedules.get(cancelled.id)?.lastRunId);
    const alertsBefore = notifications.length;
    runner.cancel(cancelled.id);
    assert.equal((await pending)?.status, 'cancelled');
    assert.equal(notifications.length, alertsBefore, 'User cancellation stays quiet');
    // Cancelling a queued definition must release its UI/remove controls even while another job waits.
    let started!: () => void;
    const ready = new Promise<void>((resolve) => (started = resolve));
    let calls = 0;
    const queueRunner = new DataHubScheduleRunner(store, {
      port: {
        run: async (_schedule, signal) => {
          calls++;
          started();
          return new Promise((_, reject) =>
            signal.addEventListener('abort', () => reject(new Error('Stopped')), { once: true })
          );
        },
        changed: () => {},
        alert: () => {},
      },
    });
    const first = queueRunner.enqueue(schedule.id);
    await ready;
    const queued = queueRunner.enqueue(protectedSchedule.id);
    queueRunner.cancel(protectedSchedule.id);
    assert(!queueRunner.state().pendingIds.includes(protectedSchedule.id));
    queueRunner.remove(protectedSchedule.id);
    queueRunner.stop();
    assert.equal((await first)?.status, 'cancelled');
    assert.equal(await queued, null);
    assert.equal(calls, 1);
    console.log(
      'PASS: native scheduled replay, quiet baselines/unchanged runs, record changes, failed-run recovery, sign-in handoff, cron callbacks, cancellation, separate windows and preload isolation'
    );
  } finally {
    runner.stop();
    for (const channel of channels) ipcMain.removeHandler(channel);
    server.closeAllConnections();
    server.close();
  }
}
