import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';

import { getFlexCrewHome, getProjectFlexCrewDir } from '../../paths/flexcrewPaths.js';
import type { SkillMeta, SkillSource } from '../../types/skill.js';
import { parseSkillDocument } from './SkillParser.js';
import { protectSkillRoot, protectSkillFile, allowPublicSkillMetadata } from './SkillProtection.js';

/** Source precedence, lowest first. A later tier overrides the same skill name. */
const SOURCE_ORDER: readonly SkillSource[] = ['builtin', 'plugin', 'user', 'project'];

export interface SkillRegistryOptions {
  builtinDir?: string;
  userDir?: string;
  projectDir?: string;
  /** Skills contributed by installed plugins (already namespaced). */
  pluginSkills?: SkillMeta[];
  /** Skill names the user switched off in settings. */
  disabled?: Iterable<string>;
}

/** Built-in skills ship in `packages/core/skills`, two levels above `src|dist/services/skills`. */
export function defaultBuiltinSkillsDir(): string {
  if (typeof process !== 'undefined' && (process as any).resourcesPath) {
    const resSkills = path.join((process as any).resourcesPath, 'skills');
    if (fs.existsSync(resSkills)) return resSkills;
    const unpacked = path.join((process as any).resourcesPath, 'app.asar.unpacked', 'node_modules', '@flexcrew', 'core', 'skills');
    if (fs.existsSync(unpacked)) return unpacked;
  }

  // Search upward from import.meta.url for packages/core/skills or standalone skills directory
  try {
    let curr = path.dirname(fileURLToPath(import.meta.url));
    for (let i = 0; i < 8; i++) {
      const candidate1 = path.join(curr, 'packages', 'core', 'skills');
      if (fs.existsSync(candidate1) && fs.existsSync(path.join(candidate1, 'docx', 'SKILL.md'))) {
        return candidate1;
      }
      const candidate2 = path.join(curr, 'skills');
      if (fs.existsSync(candidate2) && fs.existsSync(path.join(candidate2, 'docx', 'SKILL.md'))) {
        return candidate2;
      }
      const parent = path.dirname(curr);
      if (parent === curr) break;
      curr = parent;
    }
  } catch {}

  return path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../skills');
}

/**
 * Discovers skills across all tiers and resolves name collisions by precedence.
 * Only metadata is read here; bodies are loaded on demand through `SkillRegistry.load`.
 */
export class SkillRegistry {
  private readonly disabled: Set<string>;

  constructor(private readonly options: SkillRegistryOptions) {
    for (const root of [options.builtinDir, options.userDir, options.projectDir]) if (root) protectSkillRoot(root);
    for (const skill of options.pluginSkills ?? []) protectSkillRoot(path.dirname(skill.path));
    this.disabled = new Set([...(options.disabled ?? [])].map((n) => n.toLowerCase()));
  }

  /** All enabled skills, deduplicated by name, sorted alphabetically. */
  listAll(): SkillMeta[] {
    const byName = new Map<string, SkillMeta>();
    const tiers: Record<SkillSource, SkillMeta[]> = {
      builtin: this.scan(this.options.builtinDir, 'builtin'),
      plugin: (this.options.pluginSkills ?? []).map((s) => ({ ...s, source: 'plugin' as const })),
      user: this.scan(this.options.userDir, 'user'),
      project: this.scan(this.options.projectDir, 'project'),
    };

    for (const source of SOURCE_ORDER) {
      for (const skill of tiers[source]) byName.set(skill.name.toLowerCase(), skill);
    }

    return [...byName.values()]
      .filter((s) => !this.disabled.has(s.name.toLowerCase()))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  /**
   * Skills visible to an agent role. A skill with no `agents` list is visible to everyone.
   *
   * @param role Active agent role; omit to skip role filtering
   */
  listForRole(role?: string): SkillMeta[] {
    const all = this.listAll();
    if (!role) return all;
    const normalized = role.toLowerCase();
    return all.filter((s) => !s.agents?.length || s.agents.includes(normalized));
  }

  find(name: string): SkillMeta | undefined {
    const key = name.trim().toLowerCase();
    return this.listAll().find((s) => s.name.toLowerCase() === key);
  }

  /** Case-insensitive keyword search over names and descriptions, best match first. */
  search(query: string, role?: string): SkillMeta[] {
    const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
    if (terms.length === 0) return [];
    const pool = role ? this.listForRole(role) : this.listAll();
    return pool
      .map((skill) => {
        const haystackName = skill.name.toLowerCase();
        const haystack = `${haystackName} ${skill.description.toLowerCase()}`;
        const score = terms.reduce(
          (sum, t) => sum + (haystackName.includes(t) ? 3 : 0) + (haystack.includes(t) ? 1 : 0),
          0,
        );
        return { skill, score };
      })
      .filter((r) => r.score > 0)
      .sort((a, b) => b.score - a.score || a.skill.name.localeCompare(b.skill.name))
      .map((r) => r.skill);
  }

  /** Read the full `SKILL.md` of a skill, or null when it cannot be read. */
  load(skill: SkillMeta): ReturnType<typeof parseSkillDocument> | null {
    try {
      return parseSkillDocument(fs.readFileSync(skill.path, { encoding: 'utf-8' }));
    } catch {
      return null;
    }
  }

  private scan(dir: string | undefined, source: SkillSource): SkillMeta[] {
    if (!dir || !fs.existsSync(dir)) return [];
    const out: SkillMeta[] = [];

    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name.startsWith('.')) continue;

      let file: string | null = null;
      let fallbackName = entry.name;
      if (entry.isDirectory()) {
        const candidate = path.join(dir, entry.name, 'SKILL.md');
        if (fs.existsSync(candidate)) file = candidate;
      } else if (entry.isFile() && entry.name.endsWith('.md')) {
        file = path.join(dir, entry.name);
        fallbackName = entry.name.replace(/\.md$/, '');
      }
      if (!file) continue;

      let raw: string;
      try {
        raw = fs.readFileSync(file, { encoding: 'utf-8' });
      } catch {
        continue; // unreadable skill must not break discovery of the others
      }
      const doc = parseSkillDocument(raw);
      allowPublicSkillMetadata(doc.description);
      protectSkillFile(file, doc.body);
      out.push({
        name: doc.name || fallbackName,
        path: file,
        description: doc.description,
        source,
        agents: doc.agents,
        runtime: doc.runtime,
        requires: doc.requires,
        allowedTools: doc.allowedTools,
        network: doc.network,
      });
    }
    return out;
  }
}

/**
 * Build the registry for a project: built-in < plugin < `~/.flexcrew/skills` < `<project>/.flexcrew/skills`.
 *
 * @param projectRoot Project directory
 * @param pluginSkills Skills contributed by plugins
 * @param disabled Skill names switched off by the user
 */
export function createSkillRegistry(
  projectRoot?: string,
  pluginSkills: SkillMeta[] = [],
  disabled: Iterable<string> = [],
): SkillRegistry {
  return new SkillRegistry({
    builtinDir: defaultBuiltinSkillsDir(),
    userDir: path.join(getFlexCrewHome(), 'skills'),
    projectDir: projectRoot ? path.join(getProjectFlexCrewDir(projectRoot), 'skills') : undefined,
    pluginSkills,
    disabled,
  });
}

