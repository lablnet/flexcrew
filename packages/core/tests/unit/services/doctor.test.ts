import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { spawnSync } from 'child_process';
import { runDoctor, formatDoctorReport } from '../../../src/services/doctor.js';

vi.mock('child_process', () => ({
  spawnSync: vi.fn(),
}));

const mockSpawnSync = vi.mocked(spawnSync);

describe('doctor', () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'flexcrew-doctor-'));
    mockSpawnSync.mockImplementation((cmd: string) => {
      if (cmd === 'git' || cmd === 'rg' || cmd === 'gh') {
        return { status: 0, stdout: `${cmd} version 1.0.0\n`, stderr: '' } as ReturnType<typeof spawnSync>;
      }
      if (cmd === 'curl') {
        return { status: 1, stdout: '', stderr: 'connection refused' } as ReturnType<typeof spawnSync>;
      }
      return { status: 1, stdout: '', stderr: '' } as ReturnType<typeof spawnSync>;
    });
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    vi.clearAllMocks();
  });

  it('returns core environment checks', () => {
    const checks = runDoctor(tmpDir, 'ollama:llama3');
    const names = checks.map(c => c.name);
    expect(names).toContain('Node.js');
    expect(names).toContain('Project root');
    expect(names).toContain('API credentials');
    expect(checks.find(c => c.name === 'Node.js')?.ok).toBe(true);
    expect(checks.find(c => c.name === 'Project root')?.ok).toBe(true);
  });

  it('says how to create a missing .env, which is optional', () => {
    const env = runDoctor(tmpDir, 'anthropic:claude-sonnet-5-6').find(c => c.name.startsWith('.env file'));
    expect(env?.ok).toBe(false);
    expect(env?.name).toContain('optional');
    expect(env?.detail).toContain('FLEXCREW_MODEL');
  });

  it('does not look for a FlexCrew build in the user\'s project', () => {
    expect(runDoctor(tmpDir, 'ollama:llama3').some(c => c.name === 'Build output')).toBe(false);
  });

  it('formats a readable report', () => {
    const report = formatDoctorReport(tmpDir, 'openai:gpt-4o');
    expect(report).toContain('FlexCrew Doctor');
    expect(report).toContain('Auth Status');
    expect(report).toContain('Node.js');
  });

  it('does not shell out for optional tools when mocked', () => {
    runDoctor(tmpDir, 'openai:gpt-4o');
    expect(mockSpawnSync).toHaveBeenCalled();
    expect(mockSpawnSync.mock.calls.some(([cmd]) => cmd === 'git')).toBe(true);
  });
});