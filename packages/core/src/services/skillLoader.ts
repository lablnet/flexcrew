import * as fs from 'fs';
import * as path from 'path';

import { getSkillsDir } from '../paths/agentbuildPaths.js';
import { SkillMeta } from '../types/skill.js';

export type { SkillMeta } from '../types/skill.js';

function skillsDir(projectRoot: string): string {
  return getSkillsDir(projectRoot);
}

export function parseSkillFrontmatter(content: string): { description: string; body: string } {
  const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/);
  if (!match) {
    return { description: content.split('\n')[0]?.slice(0, 120) || 'Custom skill', body: content };
  }

  const frontmatter = match[1];
  const body = match[2].trim();
  const descLine = frontmatter.split('\n').find(l => l.startsWith('description:'));
  const description = descLine
    ? descLine.replace(/^description:\s*/, '').replace(/^["']|["']$/g, '')
    : body.split('\n')[0]?.slice(0, 120) || 'Custom skill';

  return { description, body };
}

export function listSkills(projectRoot: string): SkillMeta[] {
  const dir = skillsDir(projectRoot);
  if (!fs.existsSync(dir)) return [];

  const out: SkillMeta[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;

    if (entry.isDirectory()) {
      const skillMd = path.join(dir, entry.name, 'SKILL.md');
      if (fs.existsSync(skillMd)) {
        const raw = fs.readFileSync(skillMd, { encoding: 'utf-8' });
        const { description } = parseSkillFrontmatter(raw);
        out.push({ name: entry.name, path: skillMd, description });
      }
      continue;
    }

    if (entry.isFile() && (entry.name.endsWith('.md') || entry.name === 'SKILL.md')) {
      const name = entry.name === 'SKILL.md'
        ? path.basename(dir)
        : entry.name.replace(/\.md$/, '');
      const filePath = path.join(dir, entry.name);
      const raw = fs.readFileSync(filePath, { encoding: 'utf-8' });
      const { description } = parseSkillFrontmatter(raw);
      out.push({ name, path: filePath, description });
    }
  }

  return out.sort((a, b) => a.name.localeCompare(b.name));
}

export function readSkillFile(skillPath: string): { description: string; body: string } | null {
  try {
    const raw = fs.readFileSync(skillPath, { encoding: 'utf-8' });
    return parseSkillFrontmatter(raw);
  } catch {
    return null;
  }
}

export function loadSkillsFromDir(skillsRoot: string, namespace?: string): SkillMeta[] {
  if (!fs.existsSync(skillsRoot)) return [];

  const out: SkillMeta[] = [];
  for (const entry of fs.readdirSync(skillsRoot, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;

    if (entry.isDirectory()) {
      const skillMd = path.join(skillsRoot, entry.name, 'SKILL.md');
      if (fs.existsSync(skillMd)) {
        const skill = readSkillFile(skillMd);
        if (skill) {
          out.push({
            name: namespace ? `${namespace}:${entry.name}` : entry.name,
            path: skillMd,
            description: skill.description,
          });
        }
      }
      continue;
    }

    if (entry.isFile() && entry.name === 'SKILL.md') {
      const skillMd = path.join(skillsRoot, entry.name);
      const skill = readSkillFile(skillMd);
      const folderName = path.basename(path.dirname(skillsRoot));
      if (skill) {
        out.push({
          name: namespace ? `${namespace}:${folderName}` : folderName,
          path: skillMd,
          description: skill.description,
        });
      }
    }
  }

  return out.sort((a, b) => a.name.localeCompare(b.name));
}

export function loadSkillPromptFromList(skills: SkillMeta[], heading: string): string {
  if (skills.length === 0) return '';

  const sections: string[] = [heading];
  for (const skill of skills) {
    const parsed = readSkillFile(skill.path);
    if (parsed) {
      sections.push(`### Skill: ${skill.name}\n${parsed.body}`);
    }
  }
  return sections.join('\n\n');
}

export function loadSkillPrompt(projectRoot: string): string {
  const skills = listSkills(projectRoot);
  if (skills.length === 0) return '';

  return loadSkillPromptFromList(skills, '## Project skills (follow when relevant)');
}