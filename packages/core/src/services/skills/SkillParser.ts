import type { SkillDocument, SkillRuntime } from '../../types/skill.js';

const FRONTMATTER_RE = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/;
const RUNTIMES: readonly SkillRuntime[] = ['python', 'node', 'none'];

function stripQuotes(value: string): string {
  return value.trim().replace(/^["']|["']$/g, '');
}

/** Parse `[a, b]` or a bare comma list into trimmed items. */
function parseInlineList(value: string): string[] {
  const inner = value.trim().replace(/^\[|\]$/g, '');
  return inner
    .split(',')
    .map(stripQuotes)
    .filter(Boolean);
}

/**
 * Minimal YAML subset reader: scalars, inline lists, block lists, and `>`/`|`
 * block scalars. Skills use flat keys only, so a full YAML dependency is not needed.
 */
function readFrontmatterFields(block: string): Map<string, string | string[]> {
  const fields = new Map<string, string | string[]>();
  const lines = block.split(/\r?\n/);

  for (let i = 0; i < lines.length; i++) {
    const match = lines[i].match(/^([A-Za-z][\w-]*):\s*(.*)$/);
    if (!match) continue;
    const [, key, rawValue] = match;
    const value = rawValue.trim();

    if (value === '' || value === '>' || value === '|' || value === '>-' || value === '|-') {
      const collected: string[] = [];
      while (i + 1 < lines.length && /^(\s+|-\s)/.test(lines[i + 1])) {
        collected.push(lines[++i].trim());
      }
      if (collected.length > 0 && collected.every((l) => l.startsWith('- '))) {
        fields.set(key, collected.map((l) => stripQuotes(l.slice(2))));
      } else {
        const joiner = value.startsWith('|') ? '\n' : ' ';
        fields.set(key, collected.join(joiner));
      }
      continue;
    }

    fields.set(key, value.startsWith('[') ? parseInlineList(value) : stripQuotes(value));
  }
  return fields;
}

export function asList(value: string | string[] | undefined): string[] {
  if (value === undefined) return [];
  return Array.isArray(value) ? value : parseInlineList(value);
}

export function asString(value: string | string[] | undefined): string | undefined {
  if (value === undefined) return undefined;
  return Array.isArray(value) ? value.join(', ') : value;
}

/**
 * Split a Markdown document into its front matter fields and body. Null when it has no front
 * matter. Shared by every `.md` definition FlexCrew reads (skills, custom specialists).
 *
 * @param content Raw file contents
 */
export function readFrontmatter(content: string): { fields: Map<string, string | string[]>; body: string } | null {
  const match = content.match(FRONTMATTER_RE);
  return match ? { fields: readFrontmatterFields(match[1]), body: match[2].trim() } : null;
}

function firstLine(text: string, fallback: string): string {
  return text.split('\n').find((l) => l.trim())?.replace(/^#+\s*/, '').slice(0, 120) || fallback;
}

/**
 * Parse a `SKILL.md` document. Never throws: a missing or malformed
 * frontmatter degrades to a description derived from the first body line.
 *
 * @param content Raw file contents
 */
export function parseSkillDocument(content: string): SkillDocument {
  const parsed = readFrontmatter(content);
  if (!parsed) {
    return {
      description: firstLine(content, 'Custom skill'),
      body: content,
      agents: [],
      runtime: 'none',
      requires: [],
      allowedTools: [],
      network: false,
    };
  }

  const { fields, body } = parsed;
  const runtimeRaw = asString(fields.get('runtime'))?.toLowerCase() as SkillRuntime | undefined;

  return {
    name: asString(fields.get('name')),
    description: asString(fields.get('description')) || firstLine(body, 'Custom skill'),
    body,
    agents: asList(fields.get('agents')).map((a) => a.toLowerCase()),
    runtime: runtimeRaw && RUNTIMES.includes(runtimeRaw) ? runtimeRaw : 'none',
    requires: asList(fields.get('requires')),
    allowedTools: asList(fields.get('allowed-tools')),
    network: asString(fields.get('network'))?.toLowerCase() === 'true',
  };
}

