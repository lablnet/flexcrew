import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { LaunchConfigError, parseLaunchConfig, parseTestCommands, readTestCommands } from '../../../src/services/preview/launchConfig.js';

describe('test commands in launch.json', () => {
  it('reads named commands and treats a file without "tests" as having none', () => {
    expect(parseTestCommands('{"tests":[{"name":"unit","command":" pnpm test:unit "},{"name":"e2e","command":"pnpm e2e"}]}')).toEqual([
      { name: 'unit', command: 'pnpm test:unit' }, { name: 'e2e', command: 'pnpm e2e' },
    ]);
    expect(parseTestCommands('{"configurations":[]}')).toEqual([]);
  });

  it('refuses bad entries with a message', () => {
    for (const bad of ['not json', '{"tests":5}', '{"tests":[1]}', '{"tests":[{"name":"","command":"x"}]}', '{"tests":[{"name":"a"}]}', '{"tests":[{"name":"a","command":"x"},{"name":"A","command":"y"}]}']) {
      expect(() => parseTestCommands(bad), bad).toThrow(LaunchConfigError);
    }
  });

  it('reads the project file, falls back to .claude, and has none without a file', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'launch-tests-'));
    expect(readTestCommands(root)).toEqual([]);
    fs.mkdirSync(path.join(root, '.claude'));
    fs.writeFileSync(path.join(root, '.claude/launch.json'), '{"tests":[{"name":"a","command":"echo a"}]}');
    expect(readTestCommands(root)).toEqual([{ name: 'a', command: 'echo a' }]);
    fs.rmSync(root, { recursive: true, force: true });
  });
});

describe('"filter" of a test command', () => {
  it('is kept when it has {name} and refused otherwise', () => {
    expect(parseTestCommands('{"tests":[{"name":"check","command":"make check","filter":" make check T={name} "}]}')).toEqual([{ name: 'check', command: 'make check', filter: 'make check T={name}' }]);
    expect(() => parseTestCommands('{"tests":[{"name":"check","command":"make check","filter":"make check"}]}')).toThrow(/must contain \{name\}/);
  });
});

describe('environment names a launch file may not set', () => {
  it('refuses them whatever the letter case, and the ones that change how Git or a runtime starts', () => {
    for (const name of ['path', 'Node_Options', 'PYTHONPATH', 'RubyOpt', 'GIT_SSH_COMMAND', 'ELECTRON_RUN_AS_NODE', 'LD_PRELOAD']) {
      expect(() => parseLaunchConfig(`{"configurations":[{"name":"w","command":"x","env":{"${name}":"1"}}]}`)).toThrow(/may not set/);
    }
    expect(() => parseLaunchConfig('{"configurations":[{"name":"w","command":"x","env":{"MY_FLAG":"1"}}]}')).not.toThrow();
  });
});
