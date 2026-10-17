import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as process from 'node:process';
import { PluginManager } from '../../../src/plugins/PluginManager.js';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { getPluginsDir } from '../../../src/paths/flexcrewPaths.js';
import { trustWorkspace } from '../../../src/services/workspace/workspaceTrust.js';

describe('PluginManager', () => {
  let prevHome: string | undefined;

  beforeEach(() => {
    prevHome = process.env.FLEXCREW_HOME;
    process.env.FLEXCREW_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'flexcrew-home-'));
  });

  afterEach(() => {
    if (prevHome !== undefined) {
      process.env.FLEXCREW_HOME = prevHome;
    } else {
      delete process.env.FLEXCREW_HOME;
    }
  });

  it('loads manifest + skills without compiled JS (Claude-style)', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'flexcrew-plugin-'));
    const pluginDir = path.join(root, 'greeting');
    fs.mkdirSync(path.join(pluginDir, '.flexcrew-plugin'), { recursive: true });
    fs.mkdirSync(path.join(pluginDir, 'skills', 'hello'), { recursive: true });

    fs.writeFileSync(
      path.join(pluginDir, '.flexcrew-plugin', 'plugin.json'),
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
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'flexcrew-plugin-'));
    const pluginDir = path.join(getPluginsDir(root), 'demo');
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

    const untrustedManager = new PluginManager(root);
    await untrustedManager.loadAll();
    expect(untrustedManager.loaded).toHaveLength(0);

    trustWorkspace(root);
    const manager = new PluginManager(root);
    await manager.loadAll();

    expect(manager.loaded).toHaveLength(1);
    expect(manager.getCommands()).toHaveLength(1);
    expect(manager.getTools()).toHaveLength(1);
    expect(manager.getTools()[0].name).toBe('demo_tool');
  });

  it('loads global plugins from ~/.flexcrew/plugins', async () => {
    const fakeHome = fs.mkdtempSync(path.join(os.tmpdir(), 'flexcrew-home-'));
    process.env.FLEXCREW_HOME = fakeHome;

    try {
      const globalPluginsDir = path.join(fakeHome, 'plugins');
      const pluginDir = path.join(globalPluginsDir, 'global-demo');
      fs.mkdirSync(pluginDir, { recursive: true });

      fs.writeFileSync(
        path.join(pluginDir, 'index.js'),
        `export default {
          name: 'global-demo',
          description: 'global plugin',
          commands: [{
            name: 'global-cmd',
            aliases: [],
            help: 'global test',
            async execute() { return 'from global'; }
          }],
          tools: []
        };`,
        { encoding: 'utf-8' }
      );

      const root = fs.mkdtempSync(path.join(os.tmpdir(), 'flexcrew-proj-'));
      const manager = new PluginManager(root);
      await manager.loadAll();

      const globalCmd = manager.getCommands().find(c => c.name === 'global-cmd');
      expect(globalCmd).toBeDefined();
    } finally {
      delete process.env.FLEXCREW_HOME;
    }
  });
});