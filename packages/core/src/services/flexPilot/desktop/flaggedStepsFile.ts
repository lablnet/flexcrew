/**
 * The record of flagged steps on disk: one private JSON file in the FlexCrew home (mode 0600,
 * written atomically). Everything read back goes through `parseFlaggedSteps`.
 */

import * as path from 'node:path';
import { getFlexCrewHome } from '../../../paths/flexcrewPaths.js';
import { readJsonFile, writeJsonFile } from '../../workspace/jsonFileStore.js';
import { parseFlaggedSteps, withFlaggedStep, type FlaggedStep } from '../safety/flaggedSteps.js';

export class FlaggedStepsFile {
  private readonly file: string;

  constructor(dir: string = getFlexCrewHome()) {
    this.file = path.join(dir, 'flex-pilot-flagged.json');
  }

  list(): FlaggedStep[] {
    return parseFlaggedSteps(readJsonFile<unknown>(this.file, []));
  }

  add(step: FlaggedStep): void {
    writeJsonFile(this.file, withFlaggedStep(this.list(), step), { mode: 0o600 });
  }

  clear(): void {
    writeJsonFile(this.file, [], { mode: 0o600 });
  }
}
