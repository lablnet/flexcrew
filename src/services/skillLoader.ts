import * as fs from 'fs';
import * as path from 'path';

export interface SkillMeta {
  name: string;
  path: string;
  description: string;
}

function skillsDir(projectRoot: string): string {
  return path.join(projectRoot, '.agentbuild', 'skills');
}

function parseSkillFrontmatter(content: string): { description: string; body: string } {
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

export function loadSkillPrompt(projectRoot: string): string {
  const skills = listSkills(projectRoot);
  if (skills.length === 0) return '';

  const sections: string[] = ['## Project skills (follow when relevant)'];
  for (const skill of skills) {
    try {
      const raw = fs.readFileSync(skill.path, { encoding: 'utf-8' });
      const { body } = parseSkillFrontmatter(raw);
      sections.push(`### Skill: ${skill.name}\n${body}`);
    } catch {
      // skip unreadable skill
    }
  }

  return sections.join('\n\n');
}