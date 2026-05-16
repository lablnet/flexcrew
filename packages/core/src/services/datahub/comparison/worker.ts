import { parentPort, workerData } from 'node:worker_threads';
import { openDataHubDatabase } from '../database.js';
import { RunComparisonSchema, sourceRevisions, readComparisonPage } from './cache.js';
import { computeComparison } from './compute.js';
/** Worker owns all expensive SQL/JSON work and sends only progress plus one bounded result page. */
export function runComparisonWorker(): void {
  const port = parentPort;
  if (!port) throw new Error('Comparison worker requires a parent port.');
  const cancelled = new Int32Array(workerData.cancellation);
  const check = () => {
    if (Atomics.load(cancelled, 0)) throw new Error('Comparison cancelled.');
  };
  const db = openDataHubDatabase(workerData.databasePath, workerData.databaseRuntime);
  try {
    db.exec('PRAGMA busy_timeout=1000');
    check();
    const input = RunComparisonSchema.parse(workerData.input);
    const cached = db.transaction(() => {
      sourceRevisions(db, input);
      return readComparisonPage(db, input, true);
    })();
    const result =
      cached ??
      computeComparison(db, input, check, (progress) =>
        port.postMessage({ type: 'progress', progress })
      );
    check();
    db.close();
    port.postMessage({ type: 'result', result });
  } catch (error) {
    try {
      db.close();
    } catch {}
    port.postMessage({
      type: 'error',
      message: error instanceof Error ? error.message : String(error),
    });
  } finally {
    port.close();
  }
}
