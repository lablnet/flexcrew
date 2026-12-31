import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { DEFAULT_MODEL } from '../../../src/agent/constants.js';
import { ConfigManager } from '../../../src/config/loader.js';

describe('ConfigManager.loadFromEnv', () => {
  let tmpDir: string;
  const originalEnv = { ...process.env };

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'flexcrew-config-'));
    vi.unstubAllEnvs();
    for (const key of Object.keys(process.env)) {
      if (key.startsWith('FLEXCREW_') || key.startsWith('AGENTBUILD_') || key === 'MODEL' || key === 'TEMPERATURE') {
        delete process.env[key];
      }
    }
    vi.stubEnv('FLEXCREW_HOME', path.join(tmpDir, 'home'));
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    process.env = { ...originalEnv };
    vi.unstubAllEnvs();
  });

  it('loads defaults when env vars are unset', () => {
    vi.stubEnv('FLEXCREW_MODEL', '');
    vi.stubEnv('MODEL', '');
    vi.stubEnv('FLEXCREW_CONTEXT_WINDOW', '');
    const config = ConfigManager.loadFromEnv(tmpDir);
    expect(config.projectRoot).toBe(path.resolve(tmpDir));
    expect(config.model).toBe(DEFAULT_MODEL);
    expect(config.temperature).toBe(0.2);
    expect(config.contextWindow).toBe(200_000);
    expect(config.autoCompact).toBe(true);
    expect(config.autoCompactThreshold).toBe(0.85);
    expect(config.respectGitignore).toBe(true);
    expect(config.persistHistory).toBe(true);
  });

  it('reads model and temperature from env', () => {
    vi.stubEnv('FLEXCREW_MODEL', 'openai:gpt-4o');
    vi.stubEnv('FLEXCREW_TEMPERATURE', '0.7');
    const config = ConfigManager.loadFromEnv(tmpDir);
    expect(config.model).toBe('openai:gpt-4o');
    expect(config.temperature).toBe(0.7);
    expect(config.contextWindow).toBe(128_000);
  });

  it('honors FLEXCREW_CONTEXT_WINDOW override', () => {
    vi.stubEnv('FLEXCREW_CONTEXT_WINDOW', '64000');
    const config = ConfigManager.loadFromEnv(tmpDir);
    expect(config.contextWindow).toBe(64_000);
  });

  it('ignores legacy 128000 context env when model supports more', () => {
    vi.stubEnv('FLEXCREW_MODEL', 'anthropic:claude-sonnet-4-6');
    vi.stubEnv('FLEXCREW_CONTEXT_WINDOW', '128000');
    const config = ConfigManager.loadFromEnv(tmpDir);
    expect(config.contextWindow).toBe(200_000);
  });

  it('reads effort as its own setting, separate from temperature', () => {
    vi.stubEnv('FLEXCREW_EFFORT', 'XHigh');
    const config = ConfigManager.loadFromEnv(tmpDir);
    expect(config.effort).toBe('xhigh');
    expect(config.temperature).toBe(0.2);
  });

  it('ignores an effort level that does not exist', () => {
    vi.stubEnv('FLEXCREW_EFFORT', 'turbo');
    expect(ConfigManager.loadFromEnv(tmpDir).effort).toBeUndefined();
  });

  it('parses boolean and list env vars', () => {
    vi.stubEnv('FLEXCREW_AUTO_APPROVE_EDITS', 'true');
    vi.stubEnv('FLEXCREW_HEADLESS', 'true');
    vi.stubEnv('FLEXCREW_EXTRA_DIRS', ' /tmp/a , /tmp/b ');
    vi.stubEnv('FLEXCREW_ALLOWED_TOOLS', 'read_file,write_file');
    const config = ConfigManager.loadFromEnv(tmpDir);
    expect(config.autoApproveEdits).toBe(true);
    expect(config.headless).toBe(true);
    expect(config.extraDirs).toEqual(['/tmp/a', '/tmp/b']);
    expect(config.allowedTools).toEqual(['read_file', 'write_file']);
  });

  it('loads .env from project root when present', () => {
    fs.writeFileSync(
      path.join(tmpDir, '.env'),
      'FLEXCREW_SESSION_NAME=from-dotenv\n',
      { encoding: 'utf-8' }
    );
    const config = ConfigManager.loadFromEnv(tmpDir);
    expect(config.sessionName).toBe('from-dotenv');
  });

  it('prints nothing while loading .env, because scripts read stdout', () => {
    fs.writeFileSync(path.join(tmpDir, '.env'), 'FLEXCREW_SESSION_NAME=quiet\n', { encoding: 'utf-8' });
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    try {
      ConfigManager.loadFromEnv(tmpDir);
      expect(log).not.toHaveBeenCalled();
    } finally {
      log.mockRestore();
    }
  });

  it('walks up parent directories to find .env (desktop / monorepo layout)', () => {
    const parentDir = fs.mkdtempSync(path.join(os.tmpdir(), 'flexcrew-parent-'));
    const childDir = path.join(parentDir, 'packages', 'desktop');
    fs.mkdirSync(childDir, { recursive: true });
    fs.writeFileSync(
      path.join(parentDir, '.env'),
      'FLEXCREW_MODEL=anthropic:claude-sonnet-4-6\n',
      { encoding: 'utf-8' }
    );

    const cwd = process.cwd();
    try {
      process.chdir(childDir);
      const config = ConfigManager.loadFromEnv();
      expect(config.model).toBe('anthropic:claude-sonnet-4-6');
      expect(fs.realpathSync(config.projectRoot)).toBe(fs.realpathSync(parentDir));
    } finally {
      process.chdir(cwd);
      fs.rmSync(parentDir, { recursive: true, force: true });
    }
  });
});