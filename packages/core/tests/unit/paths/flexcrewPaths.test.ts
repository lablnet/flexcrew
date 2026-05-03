import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import {
  getFlexCrewHome,
  getFlexCrewDbPath,
  getProjectSlug,
  getProjectStoreDir,
  getSessionsDir,
  getSkillsDir,
  getProjectFlexCrewDir,
  getLocalMcpConfigPath,
  getMcpConfigPath,
} from '../../../src/paths/flexcrewPaths.js';

vi.mock('os', async (importOriginal) => {
  const actual = await importOriginal<typeof import('os')>();
  return { ...actual, homedir: vi.fn(actual.homedir) };
});

describe('flexcrewPaths', () => {
  let tmpHome: string;
  let projectRoot: string;
  const prevHome = process.env.FLEXCREW_HOME;
  const prevLegacyHome = process.env.AGENTBUILD_HOME;

  beforeEach(() => {
    tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'flexcrew-home-'));
    projectRoot = path.join(tmpHome, 'workspace', 'my-app');
    fs.mkdirSync(projectRoot, { recursive: true });
    process.env.FLEXCREW_HOME = path.join(tmpHome, 'home');
    vi.mocked(os.homedir).mockReturnValue(tmpHome);
  });

  afterEach(() => {
    if (prevHome === undefined) delete process.env.FLEXCREW_HOME;
    else process.env.FLEXCREW_HOME = prevHome;
    if (prevLegacyHome === undefined) delete process.env.AGENTBUILD_HOME;
    else process.env.AGENTBUILD_HOME = prevLegacyHome;
    fs.rmSync(tmpHome, { recursive: true, force: true });
  });

  it('resolves global home from FLEXCREW_HOME', () => {
    expect(getFlexCrewHome()).toBe(path.join(tmpHome, 'home'));
  });

  it('reuses existing project configuration without moving it', () => {
    const legacy = path.join(projectRoot, '.agentbuild');
    fs.mkdirSync(path.join(legacy, 'skills'), { recursive: true });
    fs.writeFileSync(path.join(legacy, 'mcp.json'), '{"mcpServers":{}}');
    expect(getProjectFlexCrewDir(projectRoot)).toBe(legacy);
    expect(getSkillsDir(projectRoot)).toBe(path.join(legacy, 'skills'));
    expect(getLocalMcpConfigPath(projectRoot)).toBe(path.join(legacy, 'mcp.json'));
    fs.mkdirSync(path.join(projectRoot, '.flexcrew'));
    expect(getProjectFlexCrewDir(projectRoot)).toBe(path.join(projectRoot, '.flexcrew'));
  });

  it('keeps legacy SQLite databases and their journals at the same path', () => {
    const store = getProjectStoreDir(projectRoot);
    const legacy = path.join(store, 'agentbuild.db');
    fs.writeFileSync(legacy, 'existing database');
    fs.writeFileSync(legacy + '-wal', 'existing journal');
    expect(getFlexCrewDbPath(projectRoot)).toBe(legacy);
    expect(fs.readFileSync(legacy + '-wal', 'utf8')).toBe('existing journal');
    const current = path.join(store, 'flexcrew.db');
    fs.writeFileSync(current, 'new database');
    expect(getFlexCrewDbPath(projectRoot)).toBe(current);
  });

  it('reuses the old global home unless a new home exists', () => {
    delete process.env.FLEXCREW_HOME;
    delete process.env.AGENTBUILD_HOME;
    expect(getFlexCrewHome()).toBe(path.join(tmpHome, '.flexcrew'));
    fs.mkdirSync(path.join(tmpHome, '.agentbuild'));
    expect(getFlexCrewHome()).toBe(path.join(tmpHome, '.agentbuild'));
    fs.mkdirSync(path.join(tmpHome, '.flexcrew'));
    expect(getFlexCrewHome()).toBe(path.join(tmpHome, '.flexcrew'));
  });

  it('accepts the old home override but prefers the new override', () => {
    process.env.AGENTBUILD_HOME = path.join(tmpHome, 'legacy-home');
    expect(getFlexCrewHome()).toBe(path.join(tmpHome, 'home'));
    delete process.env.FLEXCREW_HOME;
    expect(getFlexCrewHome()).toBe(path.join(tmpHome, 'legacy-home'));
  });

  it('creates stable project slug from absolute path', () => {
    const slug = getProjectSlug(projectRoot);
    expect(slug).toMatch(/^my-app-[a-f0-9]{8}$/);
    expect(getProjectSlug(projectRoot)).toBe(slug);
  });

  it('stores sessions under ~/.flexcrew/projects/<slug>/sessions', () => {
    const sessionsDir = getSessionsDir(projectRoot);
    expect(sessionsDir).toContain(path.join('projects'));
    expect(sessionsDir.endsWith(path.join('sessions'))).toBe(true);
    expect(fs.existsSync(sessionsDir)).toBe(true);

    const metaPath = path.join(getProjectStoreDir(projectRoot), 'meta.json');
    expect(fs.existsSync(metaPath)).toBe(true);
    const meta = JSON.parse(fs.readFileSync(metaPath, { encoding: 'utf-8' }));
    expect(meta.projectRoot).toBe(path.resolve(projectRoot));
  });

  it('stores skills inside the project .flexcrew folder', () => {
    const skillsDir = getSkillsDir(projectRoot);
    expect(skillsDir).toBe(path.join(getProjectFlexCrewDir(projectRoot), 'skills'));
    expect(skillsDir.startsWith(projectRoot)).toBe(true);
    expect(fs.existsSync(skillsDir)).toBe(true);
  });

  it('resolves global and local MCP config paths', () => {
    const globalPath = getMcpConfigPath(projectRoot);
    const localPath = getLocalMcpConfigPath(projectRoot);

    expect(globalPath).toContain(path.join('projects'));
    expect(globalPath.endsWith('mcp.json')).toBe(true);
    expect(localPath).toBe(path.join(getProjectFlexCrewDir(projectRoot), 'mcp.json'));
    expect(localPath.startsWith(projectRoot)).toBe(true);
  });
});