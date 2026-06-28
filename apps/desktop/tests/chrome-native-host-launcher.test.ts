import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  buildNativeHostLauncher,
  quotePosixShellArg,
  quoteWindowsCmdPath,
} from '../src/main/browser/chromeNativeHostInstaller.js';

describe('buildNativeHostLauncher (POSIX)', () => {
  const tempDirs: string[] = [];
  afterEach(() => {
    while (tempDirs.length > 0) rmSync(tempDirs.pop()!, { recursive: true, force: true });
  });

  it('quotes single quotes so the shell sees one literal argument', () => {
    expect(quotePosixShellArg(`it's`)).toBe(`'it'\\''s'`);
    expect(quotePosixShellArg('plain')).toBe(`'plain'`);
  });

  it.skipIf(process.platform === 'win32')(
    'runs paths with spaces, quotes, $ and backticks literally, never as commands',
    () => {
      const root = mkdtempSync(path.join(os.tmpdir(), 'flexcrew-launcher-'));
      tempDirs.push(root);
      const marker = path.join(root, 'injected');
      // A directory name that would run `touch` if the launcher interpolated it unquoted.
      const hostile = `a b 'q' "d" $HOME \`touch ${marker}\` $(touch ${marker}) ;x`;
      const binDir = path.join(root, hostile);
      mkdirSync(binDir, { recursive: true });

      // Stand-in for the Electron binary: prints each argument on its own line.
      const fakeNode = path.join(binDir, 'node $x');
      writeFileSync(fakeNode, '#!/bin/sh\nfor a in "$@"; do printf "%s\\n" "$a"; done\n');
      chmodSync(fakeNode, 0o700);
      const hostMjs = path.join(binDir, `host '$(id)'.mjs`);

      const launcher = path.join(root, 'launcher.sh');
      writeFileSync(launcher, buildNativeHostLauncher('linux', fakeNode, hostMjs));
      chmodSync(launcher, 0o700);

      const output = execFileSync('/bin/sh', [launcher, 'chrome-extension://abc/'], {
        encoding: 'utf8',
      });
      expect(output.split('\n').filter(Boolean)).toEqual([hostMjs, 'chrome-extension://abc/']);
      expect(existsSync(marker)).toBe(false);
    }
  );
});

describe('buildNativeHostLauncher (Windows)', () => {
  it('double-quotes ordinary paths, including spaces', () => {
    const script = buildNativeHostLauncher(
      'win32',
      'C:\\Program Files\\FlexCrew\\FlexCrew.exe',
      'C:\\Program Files\\FlexCrew\\resources\\chrome-extension\\native-host.mjs'
    );
    expect(script).toContain(
      '"C:\\Program Files\\FlexCrew\\FlexCrew.exe" "C:\\Program Files\\FlexCrew\\resources\\chrome-extension\\native-host.mjs" %*'
    );
    expect(script.startsWith('@echo off\r\n')).toBe(true);
  });

  it('refuses paths cmd.exe would interpret', () => {
    for (const bad of ['C:\\100%\\node.exe', 'C:\\a"b\\node.exe', 'C:\\a&b', 'C:\\a^b', 'C:\\a|b', 'C:\\a<b', 'C:\\a>b', 'C:\\a!b', 'C:\\a\nb']) {
      expect(() => quoteWindowsCmdPath(bad)).toThrow(/unsafe/);
      expect(() => buildNativeHostLauncher('win32', bad, 'C:\\host.mjs')).toThrow(/unsafe/);
      expect(() => buildNativeHostLauncher('win32', 'C:\\node.exe', bad)).toThrow(/unsafe/);
    }
  });
});
