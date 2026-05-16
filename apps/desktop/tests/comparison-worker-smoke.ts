import assert from 'node:assert/strict';
import { ipcMain, type BrowserWindow } from 'electron';
import { getDatasetStore } from '@flexcrew/core/services/datahub/datasetStore.js';
import { ComparisonWorkerClient } from '@flexcrew/core/services/datahub/comparison/workerClient.js';
import { registerComparisonHandlers } from '../src/main/ipc/comparisonHandlers.js';
import { assertApplicationSender } from '../src/main/ipcSecurity.js';

/** Exercise the production worker bundle inside Electron through the real trusted preload API. */
export async function verifyComparisonWorker(window: BrowserWindow): Promise<void> {
  const store = getDatasetStore();
  const channels: string[] = [];
  registerComparisonHandlers(
    (channel, handler) => {
      channels.push(channel);
      ipcMain.handle(channel, (event, ...args) => {
        assertApplicationSender(event);
        return handler(event, ...args);
      });
    },
    new ComparisonWorkerClient(new URL('../main/comparisonWorker.js', import.meta.url))
  );
  try {
    store.saveDataset({
      id: 'comparison-ds',
      name: 'Worker records',
      schema: { id: 'number' },
      createdAt: '',
      updatedAt: '',
    });
    for (const id of ['before', 'after']) {
      const count = id === 'before' ? 12000 : 12001;
      store.saveRun({
        id,
        datasetId: 'comparison-ds',
        status: 'completed',
        rowCount: count,
        createdAt: '',
      });
      store.saveItems(
        Array.from({ length: count }, (_, i) => ({
          id: id + i,
          datasetId: 'comparison-ds',
          runId: id,
          data: { id: i, value: id },
          createdAt: '',
        }))
      );
    }
    const input = {
      datasetId: 'comparison-ds',
      beforeRunId: 'before',
      afterRunId: 'after',
      keyField: 'id',
    };
    await window.webContents.executeJavaScript(
      `window.__comparisonProgress=[];window.agentApi.onDataHubComparisonProgress(event=>{window.__comparisonProgress.push(event);if(event.requestId==='cancel')void window.agentApi.cancelDataHubComparison('cancel');});void 0`
    );
    let ticks = 0;
    const timer = setInterval(() => ticks++, 2);
    const first = await window.webContents.executeJavaScript(
      `window.agentApi.compareDataHubRuns(${JSON.stringify(input)},'first')`
    );
    clearInterval(timer);
    assert.equal(first.cacheHit, false);
    assert.deepEqual(first.counts, { added: 1, removed: 0, updated: 12000 });
    assert.equal(first.updated.length, 50);
    assert(ticks > 5, 'Electron main loop remains responsive');
    assert(await window.webContents.executeJavaScript('window.__comparisonProgress.length>0'));
    const page = await window.webContents.executeJavaScript(
      `window.agentApi.compareDataHubRuns(${JSON.stringify({ ...input, offset: 11950 })},'page')`
    );
    assert.equal(page.cacheHit, true);
    assert.equal(page.updated[0].key, '11950');
    // A fresh identity direction builds another cache; cancellation must not affect the completed original pair.
    const reverse = { ...input, beforeRunId: 'after', afterRunId: 'before' };
    const cancelled = await window.webContents.executeJavaScript(
      `window.agentApi.compareDataHubRuns(${JSON.stringify(reverse)},'cancel').then(()=>false,error=>error.message.includes('cancelled'))`
    );
    assert.equal(cancelled, true);
    const again = await window.webContents.executeJavaScript(
      `window.agentApi.compareDataHubRuns(${JSON.stringify(input)},'after-cancel')`
    );
    assert.equal(again.cacheHit, true);
    const retry = await window.webContents.executeJavaScript(
      `window.agentApi.compareDataHubRuns(${JSON.stringify(reverse)},'retry')`
    );
    assert.equal(retry.cacheHit, false);
    assert.equal(retry.counts.removed, 1);
    store.deleteDataset('comparison-ds');
    const gone = await window.webContents.executeJavaScript(
      `window.agentApi.compareDataHubRuns(${JSON.stringify(input)},'deleted').then(()=>false,error=>error.message.includes('Dataset not found'))`
    );
    assert.equal(gone, true);
    console.log(
      'PASS: production Electron worker bundle, SQLite runtime, progress, responsive main loop, cache paging, cancellation, retry and deletion invalidation'
    );
  } finally {
    for (const channel of channels) ipcMain.removeHandler(channel);
  }
}
