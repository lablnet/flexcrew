import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { ConfigManager } from '../../../src/config/loader.js';

describe('ConfigManager.loadFromEnv', () => {
  let tmpDir: string;
  const originalEnv = { ...process.env };

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agentbuild-config-'));
    vi.unstubAllEnvs();
    for (const key of Object.keys(process.env)) {
      if (key.startsWith('AGENTBUILD_') || key === 'MODEL' || key === 'TEMPERATURE') {
        delete process.env[key];
      }
    }
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    process.env = { ...originalEnv };
    vi.unstubAllEnvs();
  });

  it('loads defaults when env vars are unset', () => {
    vi.stubEnv('AGENTBUILD_MODEL', '');
    vi.stubEnv('MODEL', '');
    vi.stubEnv('AGENTBUILD_CONTEXT_WINDOW', '');
    const config = ConfigManager.loadFromEnv(tmpDir);
    expect(config.projectRoot).toBe(path.resolve(tmpDir));
    expect(config.model).toBe('anthropic:claude-3-5-sonnet-20241022');
    expect(config.temperature).toBe(0.2);
    expect(config.contextWindow).toBe(200_000);
    expect(config.autoCompact).toBe(true);
    expect(config.autoCompactThreshold).toBe(0.85);
    expect(config.respectGitignore).toBe(true);
    expect(config.persistHistory).toBe(true);
  });

  it('reads model and temperature from env', () => {
    vi.stubEnv('AGENTBUILD_MODEL', 'openai:gpt-4o');
    vi.stubEnv('AGENTBUILD_TEMPERATURE', '0.7');
    const config = ConfigManager.loadFromEnv(tmpDir);
    expect(config.model).toBe('openai:gpt-4o');
    expect(config.temperature).toBe(0.7);
    expect(config.contextWindow).toBe(128_000);
  });

  it('honors AGENTBUILD_CONTEXT_WINDOW override', () => {
    vi.stubEnv('AGENTBUILD_CONTEXT_WINDOW', '64000');
    const config = ConfigManager.loadFromEnv(tmpDir);
    expect(config.contextWindow).toBe(64_000);
  });

  it('ignores legacy 128000 context env when model supports more', () => {
    vi.stubEnv('AGENTBUILD_MODEL', 'anthropic:claude-sonnet-4-6');
    vi.stubEnv('AGENTBUILD_CONTEXT_WINDOW', '128000');
    const config = ConfigManager.loadFromEnv(tmpDir);
    expect(config.contextWindow).toBe(200_000);
  });

  it('maps effort to temperature when set', () => {
    vi.stubEnv('AGENTBUILD_EFFORT', 'high');
    const config = ConfigManager.loadFromEnv(tmpDir);
    expect(config.effort).toBe('high');
    expect(config.temperature).toBe(0.6);
  });

  it('parses boolean and list env vars', () => {
    vi.stubEnv('AGENTBUILD_AUTO_APPROVE_EDITS', 'true');
    vi.stubEnv('AGENTBUILD_HEADLESS', 'true');
    vi.stubEnv('AGENTBUILD_EXTRA_DIRS', ' /tmp/a , /tmp/b ');
    vi.stubEnv('AGENTBUILD_ALLOWED_TOOLS', 'read_file,write_file');
    const config = ConfigManager.loadFromEnv(tmpDir);
    expect(config.autoApproveEdits).toBe(true);
    expect(config.headless).toBe(true);
    expect(config.extraDirs).toEqual(['/tmp/a', '/tmp/b']);
    expect(config.allowedTools).toEqual(['read_file', 'write_file']);
  });

  it('loads .env from project root when present', () => {
    fs.writeFileSync(
      path.join(tmpDir, '.env'),
      'AGENTBUILD_SESSION_NAME=from-dotenv\n',
      { encoding: 'utf-8' }
    );
    const config = ConfigManager.loadFromEnv(tmpDir);
    expect(config.sessionName).toBe('from-dotenv');
  });

  it('walks up parent directories to find .env (desktop / monorepo layout)', () => {
    const parentDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agentbuild-parent-'));
    const childDir = path.join(parentDir, 'packages', 'desktop');
    fs.mkdirSync(childDir, { recursive: true });
    fs.writeFileSync(
      path.join(parentDir, '.env'),
      'AGENTBUILD_MODEL=anthropic:claude-sonnet-4-6\n',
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