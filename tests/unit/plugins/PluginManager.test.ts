import { describe, it, expect } from 'vitest';
import { PluginManager } from '../../../src/plugins/PluginManager.js';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';

describe('PluginManager', () => {
  it('loads manifest + skills without compiled JS (Claude-style)', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agentbuild-plugin-'));
    const pluginDir = path.join(root, 'greeting');
    fs.mkdirSync(path.join(pluginDir, '.agentbuild-plugin'), { recursive: true });
    fs.mkdirSync(path.join(pluginDir, 'skills', 'hello'), { recursive: true });

    fs.writeFileSync(
      path.join(pluginDir, '.agentbuild-plugin', 'plugin.json'),
      JSON.stringify({ name: 'greeting', description: 'test plugin' }),
      { encoding: 'utf-8' }
    );
    fs.writeFileSync(
      path.join(pluginDir, 'skills', 'hello', 'SKILL.md'),
      '---\ndescription: Say hello\n---\n\nGreet $ARGUMENTS',
      { encoding: 'utf-8' }
    );

    const manager = new PluginManager(root, [pluginDir]);
    await manager.loadAll();

    expect(manager.loaded).toHaveLength(1);
    expect(manager.getCommands()[0].name).toBe('greeting:hello');
    expect(manager.getSkillPrompt()).toContain('Greet $ARGUMENTS');
  });

  it('loads object-style plugins with commands and tools', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agentbuild-plugin-'));
    const pluginDir = path.join(root, '.agentbuild', 'plugins', 'demo');
    fs.mkdirSync(pluginDir, { recursive: true });

    fs.writeFileSync(
      path.join(pluginDir, 'index.js'),
      `export default {
        name: 'demo',
        description: 'test plugin',
        commands: [{
          name: 'demo-cmd',
          aliases: [],
          help: 'demo',
          usage: '',
          matches(cmd) { return cmd === 'demo-cmd'; },
          async execute() { return 'ok'; }
        }],
        tools: [{
          name: 'demo_tool',
          description: 'demo tool',
          schema: { parse: (v) => v, _def: { typeName: 'ZodObject' } },
          async invoke() { return 'tool-ok'; },
          call: async function() { return this.invoke(...arguments); }
        }]
      };`,
      { encoding: 'utf-8' }
    );

    const manager = new PluginManager(root);
    await manager.loadAll();

    expect(manager.loaded).toHaveLength(1);
    expect(manager.getCommands()).toHaveLength(1);
    expect(manager.getTools()).toHaveLength(1);
    expect(manager.getTools()[0].name).toBe('demo_tool');
  });
});