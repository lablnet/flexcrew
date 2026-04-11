import { describe, it, expect } from 'vitest';
import { PluginHost } from '../../../src/plugins/PluginHost.js';
import { CodingAgent } from '../../../src/agent/CodingAgent.js';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';

describe('PluginHost', () => {
  it('reloads plugins at runtime without restart', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agentbuild-host-'));
    const pluginDir = path.join(root, '.agentbuild', 'plugins', 'demo');
    fs.mkdirSync(path.join(pluginDir, '.agentbuild-plugin'), { recursive: true });
    fs.mkdirSync(path.join(pluginDir, 'skills', 'run'), { recursive: true });
    fs.writeFileSync(
      path.join(pluginDir, '.agentbuild-plugin', 'plugin.json'),
      JSON.stringify({ name: 'demo', description: 'demo' }),
      { encoding: 'utf-8' }
    );
    fs.mkdirSync(path.join(pluginDir, '.agentbuild-plugin'), { recursive: true });
    fs.writeFileSync(
      path.join(pluginDir, 'skills', 'run', 'SKILL.md'),
      '---\ndescription: run\n---\n\nDo the thing',
      { encoding: 'utf-8' }
    );

    const config = {
      model: 'anthropic:claude-3-5-sonnet-20241022',
      temperature: 0.2,
      projectRoot: root,
      contextWindow: 128000,
      autoApproveEdits: true,
      autoApproveShell: true,
      respectGitignore: true,
      maxFileReadLines: 200,
      stream: false,
      showTokenUsage: false,
      persistHistory: false,
      headless: true,
      theme: 'classic',
    };

    const host = new PluginHost(root);
    const agent = new CodingAgent(config);
    await host.initialLoad(agent);
    expect(host.registry.get('demo:run')).toBeDefined();

    fs.mkdirSync(path.join(root, '.agentbuild', 'plugins', 'extra', '.agentbuild-plugin'), { recursive: true });
    fs.mkdirSync(path.join(root, '.agentbuild', 'plugins', 'extra', 'skills', 'new'), { recursive: true });
    fs.writeFileSync(
      path.join(root, '.agentbuild', 'plugins', 'extra', '.agentbuild-plugin', 'plugin.json'),
      JSON.stringify({ name: 'extra', description: 'extra' }),
      { encoding: 'utf-8' }
    );
    fs.writeFileSync(
      path.join(root, '.agentbuild', 'plugins', 'extra', 'skills', 'new', 'SKILL.md'),
      '---\ndescription: new skill\n---\n\nNew skill body',
      { encoding: 'utf-8' }
    );

    const msg = await host.reload(agent);
    expect(msg).toContain('2 plugin');
    expect(host.registry.get('extra:new')).toBeDefined();
  });
});