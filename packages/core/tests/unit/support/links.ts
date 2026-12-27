import * as fs from 'node:fs';

/** What `linkOrSkip` needs from a Vitest test context. */
export interface SkippableTest {
  skip(note?: string): void;
}

/**
 * Make a symbolic link for a test, or skip the test where this computer does not let the user make
 * one: Windows allows file links only to administrators and in Developer Mode. A folder is linked
 * with a junction on Windows, which needs no privilege and is the link an unprivileged process can
 * plant there, so the folder escape checks still run on Windows.
 */
export function linkOrSkip(test: SkippableTest, target: string, link: string): void {
  const folder = process.platform === 'win32' && fs.statSync(target, { throwIfNoEntry: false })?.isDirectory() === true;
  try {
    fs.symlinkSync(target, link, folder ? 'junction' : undefined);
  } catch (error) {
    if (process.platform === 'win32' && (error as NodeJS.ErrnoException).code === 'EPERM') {
      test.skip('Windows lets only administrators or Developer Mode create symbolic links to files.');
    }
    throw error;
  }
}
