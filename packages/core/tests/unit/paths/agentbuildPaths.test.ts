import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import {
  getAgentbuildHome,
  getProjectSlug,
  getProjectStoreDir,
  getSessionsDir,
  getSkillsDir,
  getProjectAgentbuildDir,
  getLocalMcpConfigPath,
  getMcpConfigPath,
} from '../../../src/paths/agentbuildPaths.js';

describe('agentbuildPaths', () => {
  let tmpHome: string;
  let projectRoot: string;
  const prevHome = process.env.AGENTBUILD_HOME;

  beforeEach(() => {
    tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'agentbuild-home-'));
    projectRoot = path.join(tmpHome, 'workspace', 'my-app');
    fs.mkdirSync(projectRoot, { recursive: true });
    process.env.AGENTBUILD_HOME = path.join(tmpHome, 'home');
  });

  afterEach(() => {
    if (prevHome === undefined) delete process.env.AGENTBUILD_HOME;
    else process.env.AGENTBUILD_HOME = prevHome;
    fs.rmSync(tmpHome, { recursive: true, force: true });
  });

  it('resolves global home from AGENTBUILD_HOME', () => {
    expect(getAgentbuildHome()).toBe(path.join(tmpHome, 'home'));
  });

  it('creates stable project slug from absolute path', () => {
    const slug = getProjectSlug(projectRoot);
    expect(slug).toMatch(/^my-app-[a-f0-9]{8}$/);
    expect(getProjectSlug(projectRoot)).toBe(slug);
  });

  it('stores sessions under ~/.agentbuild/projects/<slug>/sessions', () => {
    const sessionsDir = getSessionsDir(projectRoot);
    expect(sessionsDir).toContain(path.join('projects'));
    expect(sessionsDir.endsWith(path.join('sessions'))).toBe(true);
    expect(fs.existsSync(sessionsDir)).toBe(true);

    const metaPath = path.join(getProjectStoreDir(projectRoot), 'meta.json');
    expect(fs.existsSync(metaPath)).toBe(true);
    const meta = JSON.parse(fs.readFileSync(metaPath, { encoding: 'utf-8' }));
    expect(meta.projectRoot).toBe(path.resolve(projectRoot));
  });

  it('stores skills inside the project .agentbuild folder', () => {
    const skillsDir = getSkillsDir(projectRoot);
    expect(skillsDir).toBe(path.join(getProjectAgentbuildDir(projectRoot), 'skills'));
    expect(skillsDir.startsWith(projectRoot)).toBe(true);
    expect(fs.existsSync(skillsDir)).toBe(true);
  });

  it('resolves global and local MCP config paths', () => {
    const globalPath = getMcpConfigPath(projectRoot);
    const localPath = getLocalMcpConfigPath(projectRoot);

    expect(globalPath).toContain(path.join('projects'));
    expect(globalPath.endsWith('mcp.json')).toBe(true);
    expect(localPath).toBe(path.join(getProjectAgentbuildDir(projectRoot), 'mcp.json'));
    expect(localPath.startsWith(projectRoot)).toBe(true);
  });
});