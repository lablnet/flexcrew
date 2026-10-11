/**
 * Keeps what a chat is still to be told (finished background work) and what it is waiting for
 * (wake-ups) on disk, so neither is lost when the app is closed. Node adapter for the stores of
 * `backgroundWork.ts` and `wakeUps.ts`; a host calls `persistBackgroundWork()` once at startup.
 *
 * Reports can carry a specialist's findings or a command's output, so the files are private to the
 * user (mode 0600), like chat history.
 */
import * as path from 'node:path';
import { getFlexCrewHome } from '../../paths/flexcrewPaths.js';
import { readJsonFile, writeJsonFile } from '../workspace/jsonFileStore.js';
import { useFinishedWorkStore, type FinishedWork } from './backgroundWork.js';
import { useWakeUpStore, type PendingWakeUp } from './wakeUps.js';

function jsonStore<T>(file: string): { load(): Record<string, T>; save(value: Record<string, T>): void } {
  return {
    load: () => {
      const parsed = readJsonFile<Record<string, T>>(file, {});
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    },
    save: (value) => writeJsonFile(file, value, { mode: 0o600 }),
  };
}

/**
 * Save finished work and wake-ups under `dir` (default: the FlexCrew home) from now on, and bring
 * back what an earlier run left there.
 *
 * @param dir The folder for the two files
 */
export function persistBackgroundWork(dir: string = getFlexCrewHome()): void {
  useFinishedWorkStore(jsonStore<FinishedWork[]>(path.join(dir, 'finished-work.json')));
  useWakeUpStore(jsonStore<PendingWakeUp>(path.join(dir, 'wake-ups.json')));
}
