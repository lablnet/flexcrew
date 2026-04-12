import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { HookManager } from '../../../src/agent/hooks.js';

describe('HookManager', () => {
  let tmpDir: string;
  let manager: HookManager;
  let markerPath: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agentbuild-hooks-'));
    const hooksDir = path.join(tmpDir, '.agentbuild', 'hooks');
    fs.mkdirSync(hooksDir, { recursive: true });
    markerPath = path.join(tmpDir, 'hook-ran.txt');
    fs.writeFileSync(
      path.join(hooksDir, 'pre-tool.sh'),
      `#!/usr/bin/env bash\necho "$AGENTBUILD_HOOK_TOOL_NAME" > "${markerPath}"\n`,
      { encoding: 'utf-8', mode: 0o755 }
    );
    manager = new HookManager(tmpDir);
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('runs shell hooks with env payload', () => {
    manager.triggerPreTool('write_file', '{"path":"a.ts"}');
    expect(fs.existsSync(markerPath)).toBe(true);
    expect(fs.readFileSync(markerPath, 'utf-8').trim()).toBe('write_file');
  });

  it('no-ops when hooks directory is missing', () => {
    const emptyRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'agentbuild-no-hooks-'));
    try {
      const mgr = new HookManager(emptyRoot);
      expect(() => mgr.triggerPostEdit('src/a.ts')).not.toThrow();
    } finally {
      fs.rmSync(emptyRoot, { recursive: true, force: true });
    }
  });
});