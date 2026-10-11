/**
 * The working folder of a Server chat or helper on a machine: the signed-in user's home there,
 * read with one command when the chat starts.
 */
import * as path from 'node:path';
import { describeFailure, type ServerShell } from './serverShell.js';

export const HOME_FOLDER_LINE = 'cd ~ && pwd -P';

/** The home folder on the machine, or an error in words (unreachable, not absolute, or `/`). */
export async function homeFolderOf(shell: ServerShell): Promise<string> {
  const result = await shell.run(HOME_FOLDER_LINE);
  const failed = describeFailure(result, shell.machine);
  if (failed) throw new Error(`${shell.machine} could not be reached without a password prompt: ${failed}`);
  const home = result.stdout.trim().split('\n').pop()?.trim() ?? '';
  if (!home.startsWith('/') || path.posix.normalize(home) !== home || /[\u0000-\u001f]/.test(home)) {
    throw new Error(`${shell.machine} did not say where the home folder is.`);
  }
  if (home === '/') throw new Error(`The home folder of this user on ${shell.machine} is /, so FlexCrew has no folder of its own there. Sign in as a user with a home folder.`);
  return home;
}
