/**
 * Flex Pilot's saved routines on disk: one private JSON file in the FlexCrew home (mode 0600,
 * written atomically). Everything read back goes through `parseRoutines`.
 */

import * as path from 'node:path';
import { getFlexCrewHome } from '../../../paths/flexcrewPaths.js';
import { readJsonFile, writeJsonFile } from '../../workspace/jsonFileStore.js';
import { parseRoutines, type PilotRoutine } from '../routines/pilotRoutines.js';

export class PilotRoutinesFile {
  private readonly file: string;

  constructor(dir: string = getFlexCrewHome()) {
    this.file = path.join(dir, 'flex-pilot-routines.json');
  }

  list(): PilotRoutine[] {
    return parseRoutines(readJsonFile<unknown>(this.file, []));
  }

  write(routines: readonly PilotRoutine[]): void {
    writeJsonFile(this.file, routines, { mode: 0o600 });
  }
}
