import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { PluginHost } from '../../../src/plugins/PluginHost.js';
import { Workspace } from '../../../src/workspace/Workspace.js';
import { PluginManager } from '../../../src/plugins/PluginManager.js';
import type { CodingAgent } from '../../../src/agent/CodingAgent.js';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { getPluginsDir } from '../../../src/paths/agentbuildPaths.js';

function createMockAgent(root: string): CodingAgent {
  const workspace = new Workspace(root, false);
  return {
    workspace,
    applyExtensions: vi.fn((_manager: PluginManager) => {}),
  } as unknown as CodingAgent;
}

describe('PluginHost', () => {
  let root: string;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'agentbuild-host-'));
    const pluginDir = path.join(getPluginsDir(root), 'demo');
    fs.mkdirSync(path.join(pluginDir, '.agentbuild-plugin'), { recursive: true });
    fs.mkdirSync(path.join(pluginDir, 'skills', 'run'), { recursive: true });
    fs.writeFileSync(
      path.join(pluginDir, '.agentbuild-plugin', 'plugin.json'),
      JSON.stringify({ name: 'demo', description: 'demo' }),
      { encoding: 'utf-8' }
    );
    fs.writeFileSync(
      path.join(pluginDir, 'skills', 'run', 'SKILL.md'),
      '---\ndescription: run\n---\n\nDo the thing',
      { encoding: 'utf-8' }
    );
  });

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('reloads plugins at runtime without restart', async () => {
    const host = new PluginHost(root);
    const agent = createMockAgent(root);

    await host.initialLoad(agent);
    expect(host.registry.get('demo:run')).toBeDefined();
    expect(agent.applyExtensions).toHaveBeenCalledTimes(1);

    fs.mkdirSync(path.join(getPluginsDir(root), 'extra', '.agentbuild-plugin'), { recursive: true });
    fs.mkdirSync(path.join(getPluginsDir(root), 'extra', 'skills', 'new'), { recursive: true });
    fs.writeFileSync(
      path.join(getPluginsDir(root), 'extra', '.agentbuild-plugin', 'plugin.json'),
      JSON.stringify({ name: 'extra', description: 'extra' }),
      { encoding: 'utf-8' }
    );
    fs.writeFileSync(
      path.join(getPluginsDir(root), 'extra', 'skills', 'new', 'SKILL.md'),
      '---\ndescription: new skill\n---\n\nNew skill body',
      { encoding: 'utf-8' }
    );

    const msg = await host.reload(agent);
    expect(host.registry.get('extra:new')).toBeDefined();
    expect(msg).toContain('Reloaded');
    expect(agent.applyExtensions).toHaveBeenCalledTimes(2);
  });
});