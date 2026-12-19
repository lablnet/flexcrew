/**
 * Flex Pilot's task memory on disk: one private JSON file in the FlexCrew home (mode 0600,
 * written atomically). Everything read back goes through `parsePilotMemory`.
 */

import * as path from 'node:path';
import { getFlexCrewHome } from '../../../paths/flexcrewPaths.js';
import { readJsonFile, writeJsonFile } from '../../workspace/jsonFileStore.js';
import { EMPTY_PILOT_MEMORY, parsePilotMemory, type PilotMemory } from '../memory/pilotMemory.js';

export class PilotMemoryFile {
  private readonly file: string;

  constructor(dir: string = getFlexCrewHome()) {
    this.file = path.join(dir, 'flex-pilot-memory.json');
  }

  read(): PilotMemory {
    return parsePilotMemory(readJsonFile<unknown>(this.file, {}));
  }

  write(memory: PilotMemory): void {
    writeJsonFile(this.file, memory, { mode: 0o600 });
  }

  clear(): void {
    this.write(EMPTY_PILOT_MEMORY);
  }
}
