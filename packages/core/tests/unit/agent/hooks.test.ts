import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import * as process from 'node:process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { spawnSync } from 'child_process';
import { HookManager } from '../../../src/agent/hooks.js';
import { getHooksDir } from '../../../src/paths/flexcrewPaths.js';
import { trustWorkspace } from '../../../src/services/workspace/workspaceTrust.js';

vi.mock('child_process', () => ({
  spawnSync: vi.fn(),
}));

const mockSpawnSync = vi.mocked(spawnSync);

describe('HookManager', () => {
  let tmpDir: string;
  let fakeHome: string;
  let prevHome: string | undefined;
  let manager: HookManager;

  beforeEach(() => {
    prevHome = process.env.FLEXCREW_HOME;
    fakeHome = fs.mkdtempSync(path.join(os.tmpdir(), 'flexcrew-home-'));
    process.env.FLEXCREW_HOME = fakeHome;

    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'flexcrew-hooks-'));
    const hooksDir = getHooksDir(tmpDir);
    fs.mkdirSync(hooksDir, { recursive: true });
    fs.writeFileSync(
      path.join(hooksDir, 'pre-tool.sh'),
      '#!/usr/bin/env bash\necho ok\n',
      { encoding: 'utf-8', mode: 0o755 }
    );
    mockSpawnSync.mockReturnValue({ status: 0, stdout: 'ok\n', stderr: '' } as ReturnType<typeof spawnSync>);
    manager = new HookManager(tmpDir);
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    fs.rmSync(fakeHome, { recursive: true, force: true });
    if (prevHome !== undefined) {
      process.env.FLEXCREW_HOME = prevHome;
    } else {
      delete process.env.FLEXCREW_HOME;
    }
    vi.clearAllMocks();
  });

  it('skips project-local shell hooks when workspace is untrusted', () => {
    manager.triggerPreTool('write_file', '{"path":"a.ts"}');
    expect(mockSpawnSync).not.toHaveBeenCalled();
  });

  it('invokes project-local shell hooks with allowlisted env when workspace is trusted', () => {
    trustWorkspace(tmpDir);
    process.env.OPENAI_API_KEY = 'sk-secret-do-not-leak';
    try {
      manager.triggerPreTool('write_file', '{"path":"a.ts"}');

      expect(mockSpawnSync).toHaveBeenCalledWith(
        'bash',
        [expect.stringMatching(/pre-tool\.sh$/)],
        expect.objectContaining({
          cwd: tmpDir,
          env: expect.objectContaining({
            FLEXCREW_HOOK_TOOL_NAME: 'write_file',
            FLEXCREW_HOOK_TOOL_ARGS: '{"path":"a.ts"}',
            FLEXCREW_PROJECT_ROOT: tmpDir,
          }),
        })
      );
      const passedEnv = mockSpawnSync.mock.calls[0]?.[2]?.env as Record<string, string>;
      expect(passedEnv.OPENAI_API_KEY).toBeUndefined();
    } finally {
      delete process.env.OPENAI_API_KEY;
    }
  });

  it('no-ops when hooks directory is missing', () => {
    const emptyRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'flexcrew-no-hooks-'));
    try {
      const emptyHome = fs.mkdtempSync(path.join(os.tmpdir(), 'flexcrew-no-home-'));
      process.env.FLEXCREW_HOME = emptyHome;
      const mgr = new HookManager(emptyRoot);
      mgr.triggerPostEdit('src/a.ts');
      expect(mockSpawnSync).not.toHaveBeenCalled();
    } finally {
      process.env.FLEXCREW_HOME = fakeHome;
      fs.rmSync(emptyRoot, { recursive: true, force: true });
    }
  });

  it('invokes global hooks when present', () => {
    const globalHooksDir = path.join(fakeHome, 'hooks');
    fs.mkdirSync(globalHooksDir, { recursive: true });
    fs.writeFileSync(
      path.join(globalHooksDir, 'post-edit.sh'),
      '#!/usr/bin/env bash\necho global-edit\n',
      { encoding: 'utf-8', mode: 0o755 }
    );

    manager.triggerPostEdit('src/index.ts');

    expect(mockSpawnSync).toHaveBeenCalledWith(
      'bash',
      [path.join(globalHooksDir, 'post-edit.sh')],
      expect.objectContaining({
        cwd: tmpDir,
        env: expect.objectContaining({
          FLEXCREW_HOOK_FILE_PATH: 'src/index.ts',
          FLEXCREW_PROJECT_ROOT: tmpDir,
        }),
      })
    );
  });
});