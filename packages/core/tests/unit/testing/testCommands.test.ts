import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { availableTestCommands, chooseTestCommand } from '../../../src/services/testing/testCommands.js';

function project(files: Record<string, string>): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'test-commands-'));
  for (const [name, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
    fs.writeFileSync(path.join(root, name), text);
  }
  return root;
}

describe('available test commands', () => {
  it('offers test and e2e scripts through the package manager and skips watchers', () => {
    const root = project({
      'package.json': JSON.stringify({ scripts: { test: 'vitest run', 'test:unit': 'vitest', 'test:watch': 'vitest', e2e: 'playwright test', build: 'tsc', 'e2e:ui': 'x' } }),
      'pnpm-lock.yaml': '',
    });
    expect(availableTestCommands(root).map(t => [t.name, t.command])).toEqual([
      ['test', 'pnpm run test'], ['test:unit', 'pnpm run test:unit'], ['e2e', 'pnpm run e2e'],
    ]);
  });

  it('puts launch.json first and does not list a script twice', () => {
    const root = project({
      '.flexcrew/launch.json': '{"tests":[{"name":"test","command":"make check"}]}',
      'package.json': JSON.stringify({ scripts: { test: 'x', spec: 'y' } }),
    });
    const offered = availableTestCommands(root);
    expect(offered.map(t => `${t.source}:${t.name}`)).toEqual(['launch.json:test', 'package.json:spec']);
    expect(chooseTestCommand(offered).ok && chooseTestCommand(offered)).toMatchObject({ command: { command: 'make check' } });
  });

  it('falls back to the detected command and explains when there is none', () => {
    expect(availableTestCommands(project({ 'go.mod': 'module x' }))).toMatchObject([{ command: 'go test ./...', source: 'detected' }]);
    const none = chooseTestCommand(availableTestCommands(project({})));
    expect(none.ok).toBe(false);
  });

  it('chooses by name without caring about case and lists the known names otherwise', () => {
    const root = project({ 'package.json': JSON.stringify({ scripts: { test: 'a', 'test:unit': 'b' } }) });
    const offered = availableTestCommands(root);
    expect(chooseTestCommand(offered, 'TEST:UNIT')).toMatchObject({ ok: true, command: { command: 'npm run test:unit' } });
    expect(chooseTestCommand(offered, 'nope')).toMatchObject({ ok: false, reason: expect.stringContaining('test, test:unit') });
    expect(chooseTestCommand(offered)).toMatchObject({ ok: true, command: { name: 'test' } });
  });
});

describe('singleTestCommand', () => {
  it('narrows known runners and quotes the name', async () => {
    const { singleTestCommand } = await import('../../../src/services/testing/testCommands.js');
    expect(singleTestCommand('npx vitest run', { name: "it's ok" })).toBe(`npx vitest run -t 'it'\\''s ok'`);
    expect(singleTestCommand('pytest -q', { name: 'test_a' })).toBe(`pytest -q -k 'test_a'`);
    expect(singleTestCommand('go test ./...', { name: 'TestA/sub' })).toBe(`go test ./... -run '^TestA_sub$'`);
    expect(singleTestCommand('npm run test', { name: 'a' }, 'vitest run')).toBe(`npm run test -- -t 'a'`);
    expect(singleTestCommand('npm run test', { name: 'a' }, 'make check')).toBeNull();
    expect(singleTestCommand('vitest', { name: 'a\nb' })).toBeNull();
  });
});

describe('remoteTestCommands', () => {
  it('offers package test scripts through the machine\'s package manager, leaves watchers out, and falls back to the detected command', async () => {
    const { remoteTestCommands } = await import('../../../src/services/testing/testCommands.js');
    const pkg = JSON.stringify({ scripts: { test: 'vitest run', 'test:watch': 'vitest', e2e: 'playwright test', build: 'tsc' } });
    expect(remoteTestCommands({ packageJson: pkg, files: ['package.json', 'pnpm-lock.yaml'] }).map(c => [c.name, c.command, c.script])).toEqual([
      ['test', 'pnpm run test', 'vitest run'], ['e2e', 'pnpm run e2e', 'playwright test'],
    ]);
    expect(remoteTestCommands({ packageJson: null, files: ['Cargo.toml'] })).toEqual([{ name: 'tests', command: 'cargo test', source: 'detected' }]);
    expect(remoteTestCommands({ packageJson: 'not json', files: ['go.mod'] })[0]?.command).toBe('go test ./...');
    expect(remoteTestCommands({ packageJson: null, files: [] })).toEqual([]);
  });
});

describe('a project-supplied filter for one test', () => {
  it('replaces {name} with the quoted test name and wins over guesses', async () => {
    const { singleTestCommand } = await import('../../../src/services/testing/testCommands.js');
    expect(singleTestCommand('make check', { name: "it's" }, undefined, 'make check ONLY={name}')).toBe(`make check ONLY='it'\\''s'`);
    expect(singleTestCommand('vitest run', { name: 'a' }, undefined, 'my-runner --only {name}')).toBe(`my-runner --only 'a'`);
  });
});

describe('single test command on Windows and with cargo', () => {
  it('quotes for cmd.exe and refuses names cmd would act on, while a POSIX shell keeps single quotes', async () => {
    const { singleTestCommand } = await import('../../../src/services/testing/testCommands.js');
    expect(singleTestCommand('npx vitest run', { name: 'adds up' }, undefined, undefined, 'cmd')).toBe('npx vitest run -t "adds up"');
    for (const name of ['a & calc', 'a | b', 'x > y', '%PATH%', 'it^s', 'a!b', "it's"]) expect(singleTestCommand('npx vitest run', { name }, undefined, undefined, 'cmd')).toBeNull();
    expect(singleTestCommand('npx vitest run', { name: 'a & b' }, undefined, undefined, 'posix')).toBe(`npx vitest run -t 'a & b'`);
  });
  it('puts -- before the cargo filter so a leading dash is not an option', async () => {
    const { singleTestCommand } = await import('../../../src/services/testing/testCommands.js');
    expect(singleTestCommand('cargo test', { name: '--help' })).toBe(`cargo test -- '--help'`);
  });
});

describe('Go filters on Windows', () => {
  it('has no anchors on cmd.exe, where ^ is the escape character', async () => {
    const { singleTestCommand } = await import('../../../src/services/testing/testCommands.js');
    expect(singleTestCommand('go test ./...', { name: 'TestA/sub' }, undefined, undefined, 'cmd')).toBe('go test ./... -run TestA_sub');
    expect(singleTestCommand('go test ./...', { name: 'TestA' }, undefined, undefined, 'posix')).toBe(`go test ./... -run '^TestA$'`);
  });
});
