import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { protectedCommand } from '../../../src/execution/protectedCommand.js';

/**
 * Runs real commands inside the real macOS sandbox. The unit tests check the profile text; these
 * check that the text does what it claims, including the escapes an allow-by-default profile left
 * open. Skipped off macOS.
 */
const available = process.platform === 'darwin' && fs.existsSync('/usr/bin/sandbox-exec');

describe.skipIf(!available)('macOS sandbox behaviour', () => {
  let base: string;
  let vault: string;
  let outside: string;

  const run = (command: string, gui = false) => {
    const launch = protectedCommand(command, { roots: [vault], cwd: outside, gui });
    const result = spawnSync(launch.executable, launch.args, { encoding: 'utf8', cwd: outside });
    return { status: result.status, output: `${result.stdout}${result.stderr}` };
  };

  beforeAll(() => {
    base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'flexcrew-sandbox-')));
    vault = path.join(base, 'holder', 'vault');
    outside = path.join(base, 'work');
    fs.mkdirSync(vault, { recursive: true });
    fs.mkdirSync(outside);
    fs.writeFileSync(path.join(vault, 'secret.txt'), 'TOPSECRET');
  });

  afterAll(() => fs.rmSync(base, { recursive: true, force: true }));

  it('runs ordinary development commands, including Node programs that rename themselves', () => {
    expect(run(`node -e "process.title='renamed';console.log('node ok')"`).output).toContain('node ok');
    expect(run('npm --version').status).toBe(0);
    expect(run('git --version').status).toBe(0);
    expect(run('echo hello > note.txt && cat note.txt').output).toContain('hello');
  });

  it('hides the private folder from reads, links and copies', () => {
    const secret = path.join(vault, 'secret.txt');
    for (const command of [
      `cat ${secret}`,
      `ln -s ${secret} link && cat link`,
      `ln ${secret} hard; cat hard`,
      `cp -R ${vault} copy; cat copy/secret.txt`,
      `node -e "console.log(require('fs').readFileSync('${secret}','utf8'))"`,
    ]) {
      expect(run(command).output, command).not.toContain('TOPSECRET');
    }
    expect(run(`echo x > ${path.join(vault, 'new.txt')}`).status).not.toBe(0);
    expect(fs.existsSync(path.join(vault, 'new.txt'))).toBe(false);
  });

  it('does not let the private folder or its parents be renamed out from under the rules', () => {
    const moved = path.join(base, 'moved');
    expect(run(`mv ${vault} ${moved}; cat ${moved}/secret.txt`).output).not.toContain('TOPSECRET');
    expect(run(`mv ${path.dirname(vault)} ${moved}; cat ${moved}/vault/secret.txt`).output).not.toContain('TOPSECRET');
    expect(fs.existsSync(path.join(vault, 'secret.txt'))).toBe(true);
  });

  it('refuses the routes that start a process outside the sandbox', () => {
    const escaped = path.join(outside, 'escaped.txt');
    const copy = `/bin/cp ${path.join(vault, 'secret.txt')} ${escaped}`;
    run(`launchctl submit -l flexcrew.sandbox.test -- ${copy}`);
    run(`osascript -e 'do shell script "${copy}"'`);
    // `open` hands a file to Launch Services, which would run it unsandboxed.
    fs.writeFileSync(path.join(outside, 'escape.command'), `#!/bin/sh\n${copy}\n`, { mode: 0o755 });
    const opened = run('open -g escape.command');
    spawnSync('launchctl', ['remove', 'flexcrew.sandbox.test']);
    expect(opened.status).not.toBe(0);
    expect(fs.existsSync(escaped)).toBe(false);
  });

  it('keeps the same protection for windowed apps', () => {
    expect(run(`cat ${path.join(vault, 'secret.txt')}`, true).output).not.toContain('TOPSECRET');
    expect(run('open -g /System/Applications/Calculator.app', true).status).not.toBe(0);
  });
});
