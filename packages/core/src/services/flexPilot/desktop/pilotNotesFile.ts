/** Flex Pilot's instructions and app notes on disk: one private JSON file in the FlexCrew home. */

import * as path from 'node:path';
import { getFlexCrewHome } from '../../../paths/flexcrewPaths.js';
import { readJsonFile, writeJsonFile } from '../../workspace/jsonFileStore.js';
import { parsePilotNotes, type PilotNotes } from '../notes/pilotNotes.js';

export class PilotNotesFile {
  private readonly file: string;

  constructor(dir: string = getFlexCrewHome()) {
    this.file = path.join(dir, 'flex-pilot-notes.json');
  }

  read(): PilotNotes {
    return parsePilotNotes(readJsonFile<unknown>(this.file, {}));
  }

  write(notes: PilotNotes): void {
    writeJsonFile(this.file, notes, { mode: 0o600 });
  }
}
