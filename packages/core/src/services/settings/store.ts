import * as fs from 'node:fs';
import * as path from 'node:path';
import { randomUUID } from 'node:crypto';
import { getFlexCrewHome } from '../../paths/flexcrewPaths.js';
import { settingsSchema, type AppSettings } from './types.js';

/** Replace files atomically, with private permissions, without truncating prior saved data. */
export function writePrivateFile(filename: string, data: string | Uint8Array): void {
  fs.mkdirSync(path.dirname(filename), { recursive: true, mode: 0o700 });
  const temporary = `${filename}.${randomUUID()}.tmp`;
  try {
    fs.writeFileSync(temporary, data, { mode: 0o600, flag: 'wx' });
    fs.renameSync(temporary, filename);
  } finally {
    fs.rmSync(temporary, { force: true });
  }
}

export class SettingsStore {
  constructor(readonly directory = path.join(getFlexCrewHome(), 'settings')) {}

  read(): AppSettings {
    const filename = path.join(this.directory, 'config.json');
    if (!fs.existsSync(filename)) return settingsSchema.parse({ version: 1, revision: 0, providers: [] });
    // Corrupt documents must never be mistaken for empty settings and overwritten.
    return settingsSchema.parse(JSON.parse(fs.readFileSync(filename, 'utf8')));
  }

  save(settings: AppSettings, expectedRevision: number): AppSettings {
    if (this.read().revision !== expectedRevision) {
      throw new Error('Settings changed. Reload settings before saving again.');
    }
    const next = settingsSchema.parse({ ...settings, revision: expectedRevision + 1 });
    writePrivateFile(path.join(this.directory, 'config.json'), JSON.stringify(next, null, 2) + '\n');
    return next;
  }
}
