/**
 * Flex Pilot's run history on disk: one private JSON file in the FlexCrew home (mode 0600,
 * written atomically). Everything read back goes through `parseRunRecords`.
 */

import * as path from 'node:path';
import { getFlexCrewHome } from '../../../paths/flexcrewPaths.js';
import { readJsonFile, writeJsonFile } from '../../workspace/jsonFileStore.js';
import { parseRunRecords, withRecord, type PilotRunRecord } from '../history/runHistory.js';

export class RunHistoryFile {
  private readonly file: string;

  constructor(dir: string = getFlexCrewHome()) {
    this.file = path.join(dir, 'flex-pilot-history.json');
  }

  list(): PilotRunRecord[] {
    return parseRunRecords(readJsonFile<unknown>(this.file, []));
  }

  add(record: PilotRunRecord): void {
    writeJsonFile(this.file, withRecord(this.list(), record), { mode: 0o600 });
  }

  find(id: string): PilotRunRecord | null {
    return this.list().find((r) => r.id === id) ?? null;
  }

  clear(): void {
    writeJsonFile(this.file, [], { mode: 0o600 });
  }
}
