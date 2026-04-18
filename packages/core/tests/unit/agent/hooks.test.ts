import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { spawnSync } from 'child_process';
import { HookManager } from '../../../src/agent/hooks.js';
import { getHooksDir } from '../../../src/paths/agentbuildPaths.js';

vi.mock('child_process', () => ({
  spawnSync: vi.fn(),
}));

const mockSpawnSync = vi.mocked(spawnSync);

describe('HookManager', () => {
  let tmpDir: string;
  let manager: HookManager;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agentbuild-hooks-'));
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
    vi.clearAllMocks();
  });

  it('invokes shell hooks with tool env payload', () => {
    manager.triggerPreTool('write_file', '{"path":"a.ts"}');

    expect(mockSpawnSync).toHaveBeenCalledWith(
      'bash',
      [expect.stringMatching(/pre-tool\.sh$/)],
      expect.objectContaining({
        cwd: tmpDir,
        env: expect.objectContaining({
          AGENTBUILD_HOOK_TOOL_NAME: 'write_file',
          AGENTBUILD_HOOK_TOOL_ARGS: '{"path":"a.ts"}',
          AGENTBUILD_PROJECT_ROOT: tmpDir,
        }),
      })
    );
  });

  it('no-ops when hooks directory is missing', () => {
    const emptyRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'agentbuild-no-hooks-'));
    try {
      const mgr = new HookManager(emptyRoot);
      mgr.triggerPostEdit('src/a.ts');
      expect(mockSpawnSync).not.toHaveBeenCalled();
    } finally {
      fs.rmSync(emptyRoot, { recursive: true, force: true });
    }
  });
});