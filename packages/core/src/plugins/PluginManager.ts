import * as fs from 'fs';
import { privacyConfiguration } from '../services/privacy/runtime.js';
import { SettingsStore } from '../services/settings/store.js';
import * as path from 'path';
import { pathToFileURL } from 'url';
import { Command } from '../commands/base.js';
import { AgentPlugin } from './AgentPlugin.js';
import { PluginSkillCommand } from './PluginSkillCommand.js';
import {
  LoadedPlugin,
  PluginContext,
  PluginManifest,
  PluginManifestJson,
  PluginModule,
} from '../types/plugin.js';
import { Workspace } from '../workspace/Workspace.js';
import { StructuredTool } from '@langchain/core/tools';
import { loadSkillPromptFromList, loadSkillsFromDir } from '../services/skillLoader.js';
import type { SkillMeta } from '../types/skill.js';
import { getPluginsDir, getGlobalPluginsDir } from '../paths/flexcrewPaths.js';
import { readJsonFile } from '../services/workspace/jsonFileStore.js';
import { isWorkspaceTrusted } from '../services/workspace/workspaceTrust.js';

const MANIFEST_DIRS = ['.flexcrew-plugin', '.agentbuild-plugin', '.claude-plugin'];

function isCommandLike(value: unknown): value is Command {
  return (
    typeof value === 'object' &&
    value !== null &&
    'name' in value &&
    'execute' in value &&
    typeof (value as Command).execute === 'function'
  );
}

function readManifest(pluginRoot: string): PluginManifestJson | null {
  for (const dir of MANIFEST_DIRS) {
    const manifestPath = path.join(pluginRoot, dir, 'plugin.json');
    const manifest = readJsonFile<PluginManifestJson | null>(manifestPath, null);
    if (manifest) return manifest;
  }
  return null;
}

function manifestFromJson(json: PluginManifestJson | null, fallbackName: string): PluginManifest {
  if (!json) return { name: fallbackName };
  return {
    name: json.name || fallbackName,
    version: json.version,
    description: json.description,
    author: json.author,
  };
}

function manifestFromModule(mod: PluginModule, fallbackName: string): PluginManifest {
  if (mod.manifest) return mod.manifest;
  return {
    name: mod.name || fallbackName,
    version: mod.version,
    description: mod.description,
  };
}

export class PluginManager {
  private plugins: LoadedPlugin[] = [];
  private projectRoot: string;
  private extraDirs: string[];
  private reloadGeneration = 0;

  constructor(projectRoot: string, extraDirs: string[] = []) {
    this.projectRoot = projectRoot;
    this.extraDirs = extraDirs;
  }

  get loaded(): LoadedPlugin[] {
    return [...this.plugins];
  }

  /** Change host-configured plugin locations before an explicit reload. */
  setExtraDirs(dirs: string[]): void { this.extraDirs = [...dirs]; }

  getCommands(): Command[] {
    return this.plugins.flatMap(p => p.commands);
  }

  getTools(): StructuredTool[] {
    return this.plugins.flatMap(p => p.tools);
  }

  /** Plugin skill metadata for the on-demand skill catalog. */
  getSkills(): SkillMeta[] {
    return this.plugins.flatMap(p =>
      p.skills.map(s => ({ ...s }))
    );
  }

  getSkillPrompt(): string {
    const allSkills = this.plugins.flatMap(p =>
      p.skills.map(s => ({ ...s }))
    );
    return loadSkillPromptFromList(allSkills, '## Plugin skills (follow when relevant)');
  }

  async loadAll(workspace?: Workspace): Promise<void> {
    this.plugins = [];
    this.reloadGeneration += 1;
    // Plugins execute arbitrary host JavaScript; network rules cannot safely constrain them in-process.
    if (privacyConfiguration().privateMode) return;

    const ctx: PluginContext = {
      projectRoot: this.projectRoot,
      workspace: workspace || new Workspace(this.projectRoot, true),
    };

    const disabled = new Set(new SettingsStore().read().disabledPlugins);
    const roots = this.discoverPluginRoots().filter(root => !disabled.has(root));
    for (const root of roots) {
      await this.loadPluginRoot(root, ctx);
    }
  }

  async reload(workspace?: Workspace): Promise<void> {
    await this.loadAll(workspace);
  }

  private discoverPluginRoots(): string[] {
    const roots = new Set<string>();

    const scanDirectory = (dir: string) => {
      if (!fs.existsSync(dir)) return;
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (entry.name.startsWith('.')) continue;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          roots.add(full);
        } else if (entry.isFile() && entry.name.endsWith('.js')) {
          roots.add(full);
        }
      }
    };

    // 1. Global plugins: ~/.flexcrew/plugins/
    try {
      scanDirectory(getGlobalPluginsDir());
    } catch {
      // ignore permissions or non-existent global dir
    }

    // 2. Project-local plugins: <project>/.flexcrew/plugins/
    try {
      scanDirectory(getPluginsDir(this.projectRoot));
    } catch {
      // ignore errors
    }

    // 3. Extra configured directories
    for (const dir of this.extraDirs) {
      const resolved = path.resolve(dir);
      if (!fs.existsSync(resolved)) continue;

      if (this.looksLikePluginRoot(resolved)) {
        roots.add(resolved);
        continue;
      }

      for (const entry of fs.readdirSync(resolved, { withFileTypes: true })) {
        if (entry.name.startsWith('.')) continue;
        const full = path.join(resolved, entry.name);
        if (entry.isDirectory() && this.looksLikePluginRoot(full)) {
          roots.add(full);
        }
      }
    }

    return [...roots];
  }

  private looksLikePluginRoot(dir: string): boolean {
    if (!fs.existsSync(dir)) return false;
    if (fs.statSync(dir).isFile()) return dir.endsWith('.js');
    if (readManifest(dir)) return true;
    if (fs.existsSync(path.join(dir, 'skills'))) return true;
    if (fs.existsSync(path.join(dir, 'index.js'))) return true;
    if (fs.existsSync(path.join(dir, 'SKILL.md'))) return true;
    return false;
  }

  private async loadPluginRoot(pluginRoot: string, ctx: PluginContext): Promise<void> {
    const fallbackName = fs.statSync(pluginRoot).isFile()
      ? path.basename(pluginRoot, '.js')
      : path.basename(pluginRoot);

    const manifestJson = fs.statSync(pluginRoot).isDirectory() ? readManifest(pluginRoot) : null;
    const manifest = manifestFromJson(manifestJson, fallbackName);
    const commands: Command[] = [];
    const tools: StructuredTool[] = [];
    const skills: LoadedPlugin['skills'] = [];

    if (fs.statSync(pluginRoot).isDirectory()) {
      const skillsDir = path.join(pluginRoot, 'skills');
      const pluginSkills = loadSkillsFromDir(skillsDir, manifest.name);
      for (const skill of pluginSkills) {
        const shortName = skill.name.includes(':')
          ? skill.name.split(':').slice(1).join(':')
          : skill.name;
        skills.push({ name: skill.name, path: skill.path, description: skill.description });
        commands.push(new PluginSkillCommand(manifest.name, shortName, skill.path, skill.description));
      }

      const rootSkill = path.join(pluginRoot, 'SKILL.md');
      if (fs.existsSync(rootSkill)) {
        const shortName = manifest.name;
        skills.push({ name: `${manifest.name}:${shortName}`, path: rootSkill, description: manifest.description || shortName });
        commands.push(new PluginSkillCommand(manifest.name, shortName, rootSkill, manifest.description || 'Plugin skill'));
      }

      const projectPluginsRoot = path.resolve(getPluginsDir(this.projectRoot));
      const resolvedRoot = path.resolve(pluginRoot);
      const isProjectLocal = resolvedRoot === projectPluginsRoot || resolvedRoot.startsWith(projectPluginsRoot + path.sep);
      const allowExecutableJs = !isProjectLocal || isWorkspaceTrusted(this.projectRoot);

      const indexJs = path.join(pluginRoot, 'index.js');
      if (allowExecutableJs && fs.existsSync(indexJs)) {
        const loaded = await this.loadJsModule(indexJs, fallbackName, ctx);
        if (loaded) {
          commands.push(...loaded.commands);
          tools.push(...loaded.tools);
          if (loaded.manifest.description && !manifest.description) {
            manifest.description = loaded.manifest.description;
          }
        }
      }
    } else if (pluginRoot.endsWith('.js')) {
      const projectPluginsRoot = path.resolve(getPluginsDir(this.projectRoot));
      const resolvedRoot = path.resolve(pluginRoot);
      const isProjectLocal = resolvedRoot === projectPluginsRoot || resolvedRoot.startsWith(projectPluginsRoot + path.sep);
      if (!isProjectLocal || isWorkspaceTrusted(this.projectRoot)) {
        const loaded = await this.loadJsModule(pluginRoot, fallbackName, ctx);
        if (loaded) {
          commands.push(...loaded.commands);
          tools.push(...loaded.tools);
        }
      }
    }

    if (commands.length === 0 && tools.length === 0 && skills.length === 0) {
      return;
    }

    this.plugins.push({
      manifest,
      source: pluginRoot,
      rootDir: pluginRoot,
      commands,
      tools,
      skills,
    });
  }

  private async loadJsModule(
    filePath: string,
    fallbackName: string,
    ctx: PluginContext
  ): Promise<Pick<LoadedPlugin, 'manifest' | 'commands' | 'tools'> | null> {
    try {
      const fileUrl = pathToFileURL(path.resolve(filePath)).href;
      const mod = await import(`${fileUrl}?reload=${this.reloadGeneration}`);
      const normalized = this.normalizeModule(mod, fallbackName, filePath, ctx);
      if (!normalized) return null;
      return {
        manifest: normalized.manifest,
        commands: normalized.commands,
        tools: normalized.tools,
      };
    } catch {
      return null;
    }
  }

  private normalizeModule(
    mod: { default?: unknown },
    fallbackName: string,
    source: string,
    ctx: PluginContext
  ): Omit<LoadedPlugin, 'source' | 'rootDir' | 'skills'> | null {
    const exported = mod.default;
    if (!exported) return null;

    if (
      exported instanceof AgentPlugin ||
      (typeof exported === 'object' &&
        exported !== null &&
        'manifest' in exported &&
        typeof (exported as AgentPlugin).commands === 'function')
    ) {
      const plugin = exported as AgentPlugin;
      void plugin.onLoad(ctx);
      return {
        manifest: plugin.manifest,
        commands: plugin.commands(),
        tools: plugin.tools(),
      };
    }

    if (isCommandLike(exported)) {
      const cmd = exported as Command;
      return {
        manifest: { name: cmd.name, description: cmd.help },
        commands: [cmd],
        tools: [],
      };
    }

    const objectPlugin = exported as PluginModule;
    if (typeof objectPlugin === 'object' && objectPlugin !== null) {
      void objectPlugin.onLoad?.(ctx);
      return {
        manifest: manifestFromModule(objectPlugin, fallbackName),
        commands: objectPlugin.commands || [],
        tools: objectPlugin.tools || [],
      };
    }

    return null;
  }
}
