/**
 * Reads what a project on another machine offers as test commands: its package.json and the names
 * in its folder, through one short read-only command each. The rules that turn that into commands
 * are core's `remoteTestCommands`.
 */
import { shellQuote } from '@flexcrew/core/services/remote/connection.js';
import type { RemoteExec } from '@flexcrew/core/services/remote/workspaceFs.js';
import { remoteTestCommands, type OfferedTestCommand } from '@flexcrew/core/services/testing/testCommands.js';

export async function readRemoteTestCommands(exec: RemoteExec, folder: string): Promise<{ commands: Array<OfferedTestCommand & { script?: string }>; problem?: string }> {
  try {
    const files = await exec(`cd ${shellQuote(folder)} && ls -1 2>/dev/null`);
    if (files.code !== 0) return { commands: [], problem: 'The folder on the other machine could not be read.' };
    const names = files.stdout.toString('utf8').split('\n').map(line => line.trim()).filter(Boolean).slice(0, 500);
    let packageJson: string | null = null;
    if (names.includes('package.json')) {
      const pkg = await exec(`cd ${shellQuote(folder)} && head -c 200000 package.json`);
      packageJson = pkg.code === 0 ? pkg.stdout.toString('utf8') : null;
    }
    return { commands: remoteTestCommands({ packageJson, files: names }) };
  } catch (error) {
    return { commands: [], problem: error instanceof Error ? error.message : 'The other machine could not be reached.' };
  }
}
