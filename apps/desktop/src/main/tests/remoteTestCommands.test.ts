import { describe, expect, it } from 'vitest';
import { readRemoteTestCommands } from './remoteTestCommands.js';

const result = (stdout: string, code = 0) => ({ code, stdout: Buffer.from(stdout), stderr: '' });

describe('readRemoteTestCommands', () => {
  it('reads the folder and package.json there and offers the test scripts', async () => {
    const lines: string[] = [];
    const exec = async (line: string) => {
      lines.push(line);
      return line.includes('ls -1') ? result('package.json\nyarn.lock\n') : result(JSON.stringify({ scripts: { test: 'jest' } }));
    };
    const read = await readRemoteTestCommands(exec as never, "/home/me/it's");
    expect(read.commands.map(c => [c.name, c.command, c.script])).toEqual([['test', 'yarn test', 'jest']]);
    expect(lines[0]).toContain(`cd '/home/me/it'\\''s'`);
  });

  it('says so when the folder or the machine cannot be read', async () => {
    expect((await readRemoteTestCommands((async () => result('', 1)) as never, '/x')).problem).toContain('could not be read');
    expect((await readRemoteTestCommands((async () => { throw new Error('timed out'); }) as never, '/x')).problem).toBe('timed out');
  });
});
