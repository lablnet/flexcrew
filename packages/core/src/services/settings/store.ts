import * as path from 'node:path';
import { getFlexCrewHome } from '../../paths/flexcrewPaths.js';
import { settingsSchema, type AppSettings } from './types.js';
import { readJsonFile, writeJsonFile, writePrivateFile } from '../workspace/jsonFileStore.js';

export { writePrivateFile };

export class SettingsStore {
  constructor(readonly directory = path.join(getFlexCrewHome(), 'settings')) {}

  read(): AppSettings {
    const filename = path.join(this.directory, 'config.json');
    return readJsonFile(filename, {
      fallback: settingsSchema.parse({ version: 1, revision: 0, providers: [] }),
      schema: settingsSchema,
      throwOnCorrupt: true,
    });
  }

  save(settings: AppSettings, expectedRevision: number): AppSettings {
    if (this.read().revision !== expectedRevision) {
      throw new Error('Settings changed. Reload settings before saving again.');
    }
    const next = settingsSchema.parse({ ...settings, revision: expectedRevision + 1 });
    writeJsonFile(path.join(this.directory, 'config.json'), next, { mode: 0o600 });
    return next;
  }
}
