import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {
  canStartSubagents,
  loadSpecialistDefinitions,
  parseSpecialistDefinition,
  resolveSpecialistModel,
  specialistCatalogNote,
  specialistTools,
  SPECIALIST_DEFINITION_LIMITS,
} from '../../../src/services/specialists/specialistDefinitions.js';

const file = (front: string, body = 'Check every migration.') => `---\n${front}\n---\n${body}\n`;

describe('parseSpecialistDefinition', () => {
  it('reads the description, base role, tools, model and instructions', () => {
    const definition = parseSpecialistDefinition('sql-review.md', file('description: Reviews SQL migrations.\nbase: review\ntools: read_file, Text_Search\nmodel: anthropic:claude-haiku-4-5'), 'project');
    expect(definition).toEqual({
      name: 'sql-review',
      description: 'Reviews SQL migrations.',
      base: 'review',
      tools: ['read_file', 'text_search'],
      model: 'anthropic:claude-haiku-4-5',
      prompt: 'Check every migration.',
      tier: 'project',
    });
  });

  it('defaults to the read-only explore role and no tool limit', () => {
    expect(parseSpecialistDefinition('finder.md', file('description: Finds things.'), 'user')).toMatchObject({ name: 'finder', base: 'explore', tools: [] });
    expect(parseSpecialistDefinition('finder.md', file('description: Finds things.\nbase: root'), 'user')?.base).toBe('explore');
  });

  it('refuses a file without front matter, without a description, or with a bad name', () => {
    expect(parseSpecialistDefinition('a.md', 'just text', 'user')).toBeNull();
    expect(parseSpecialistDefinition('a.md', file('base: review'), 'user')).toBeNull();
    expect(parseSpecialistDefinition('Bad Name!.md', file('description: x'), 'user')).toBeNull();
    expect(parseSpecialistDefinition('a.md', file('name: ../etc\ndescription: x'), 'user')).toBeNull();
  });

  it('never lets a definition take the name of a built-in role', () => {
    expect(parseSpecialistDefinition('review.md', file('description: Mine.'), 'project')).toBeNull();
    expect(parseSpecialistDefinition('x.md', file('name: coding\ndescription: Mine.'), 'project')).toBeNull();
  });

  it('drops a model that is not a provider:model id, and odd tool names', () => {
    const definition = parseSpecialistDefinition('a.md', file('description: x\nmodel: $(rm -rf)\ntools: [read_file, "bad tool", ../x]'), 'user')!;
    expect(definition.model).toBeUndefined();
    expect(definition.tools).toEqual(['read_file']);
  });

  it('bounds the description', () => {
    const definition = parseSpecialistDefinition('a.md', file(`description: ${'d'.repeat(1000)}`), 'user')!;
    expect(definition.description).toHaveLength(SPECIALIST_DEFINITION_LIMITS.descriptionChars);
  });
});

describe('loadSpecialistDefinitions', () => {
  let root: string;
  beforeEach(() => { root = fs.mkdtempSync(path.join(os.tmpdir(), 'specialists-')); });
  afterEach(() => fs.rmSync(root, { recursive: true, force: true }));
  const write = (tier: string, name: string, content: string) => {
    fs.mkdirSync(path.join(root, tier), { recursive: true });
    fs.writeFileSync(path.join(root, tier, name), content);
  };
  const folders = () => ({ project: path.join(root, 'project'), user: path.join(root, 'user') });

  it('lists project definitions first, and a project file replaces a user file of the same name', () => {
    write('user', 'docs.md', file('description: User docs writer.'));
    write('user', 'sql.md', file('description: User SQL.'));
    write('project', 'sql.md', file('description: Project SQL.'));
    expect(loadSpecialistDefinitions(folders()).map((definition) => [definition.name, definition.description, definition.tier])).toEqual([
      ['sql', 'Project SQL.', 'project'],
      ['docs', 'User docs writer.', 'user'],
    ]);
  });

  it('skips links, oversized files, other file types and files that are not definitions', () => {
    write('project', 'good.md', file('description: Good.'));
    write('project', 'notes.txt', file('description: Not markdown.'));
    write('project', 'broken.md', 'no front matter');
    write('project', 'huge.md', file('description: Huge.', 'x'.repeat(SPECIALIST_DEFINITION_LIMITS.fileBytes)));
    const outside = path.join(root, 'outside.md');
    fs.writeFileSync(outside, file('description: Linked.'));
    fs.symlinkSync(outside, path.join(root, 'project', 'linked.md'));
    expect(loadSpecialistDefinitions(folders()).map((definition) => definition.name)).toEqual(['good']);
  });

  it('is empty when the folders do not exist, and without a project folder reads only the user\'s', () => {
    expect(loadSpecialistDefinitions(folders())).toEqual([]);
    write('user', 'mine.md', file('description: Mine.'));
    write('project', 'theirs.md', file('description: Theirs.'));
    expect(loadSpecialistDefinitions({ user: path.join(root, 'user') }).map((definition) => definition.name)).toEqual(['mine']);
  });
});

describe('specialistTools', () => {
  it('only narrows what the role allows', () => {
    expect(specialistTools({ tools: ['read_file', 'run_shell'] }, ['read_file', 'text_search'])).toEqual(['read_file']);
    expect(specialistTools({ tools: ['read_file'] }, undefined)).toEqual(['read_file']);
  });

  it('never returns an empty list, which would mean every tool', () => {
    expect(specialistTools({ tools: [] }, ['read_file'])).toBeUndefined();
    expect(specialistTools({ tools: ['run_shell'] }, ['read_file'])).toBeUndefined();
  });
});

describe('resolveSpecialistModel', () => {
  const chatModel = 'anthropic:claude-opus-5-5';
  const offered = ['anthropic:claude-opus-5-5', 'anthropic:claude-haiku-5-5'];
  const custom = (model: string, tier: 'project' | 'user' = 'project') => ({ name: 'sql', model, tier });

  it('uses a definition\'s model only when Settings offers it', () => {
    expect(resolveSpecialistModel({ role: 'review', definition: custom('anthropic:claude-haiku-5-5'), offered, chatModel })).toEqual({ model: 'anthropic:claude-haiku-5-5' });
    const refused = resolveSpecialistModel({ role: 'review', definition: custom('openai:gpt-expensive'), offered, chatModel });
    expect(refused.model).toBeUndefined();
    expect(refused.note).toContain('not enabled in Settings');
  });

  it('without a list from the host, lets only the user\'s own definition choose a model', () => {
    expect(resolveSpecialistModel({ role: 'review', definition: custom('openai:gpt-x', 'project'), chatModel }).model).toBeUndefined();
    expect(resolveSpecialistModel({ role: 'review', definition: custom('openai:gpt-x', 'user'), chatModel })).toEqual({ model: 'openai:gpt-x' });
  });

  it('applies the search-specialist setting to explore and research only', () => {
    const exploreModel = 'anthropic:claude-haiku-5-5';
    expect(resolveSpecialistModel({ role: 'explore', exploreModel, offered, chatModel })).toEqual({ model: exploreModel });
    expect(resolveSpecialistModel({ role: 'research', exploreModel, offered, chatModel })).toEqual({ model: exploreModel });
    expect(resolveSpecialistModel({ role: 'review', exploreModel, offered, chatModel })).toEqual({});
    expect(resolveSpecialistModel({ role: 'coding', exploreModel, offered, chatModel })).toEqual({});
  });

  it('ignores a setting that names a model Settings no longer offers, or the chat\'s own', () => {
    expect(resolveSpecialistModel({ role: 'explore', exploreModel: 'openai:gone', offered, chatModel })).toEqual({});
    expect(resolveSpecialistModel({ role: 'explore', exploreModel: chatModel, offered, chatModel })).toEqual({});
  });
});

describe('what the agent is told', () => {
  it('lists each custom specialist with its base role, and says nothing when there are none', () => {
    expect(specialistCatalogNote([])).toBe('');
    const note = specialistCatalogNote([{ name: 'sql', description: 'Reviews SQL.', base: 'review', tools: [], prompt: '', tier: 'project' }]);
    expect(note).toContain('spawn_subagent');
    expect(note).toContain('- sql: Reviews SQL. (review)');
  });

  it('tells only primary Code and Cowork agents', () => {
    expect(canStartSubagents({ role: 'coding', config: {} })).toBe(true);
    expect(canStartSubagents({ agentMode: 'cowork', config: {} })).toBe(true);
    expect(canStartSubagents({ role: 'coding', config: { isSubagent: true } })).toBe(false);
    expect(canStartSubagents({ role: 'finance', agentMode: 'finance', config: {} })).toBe(false);
  });
});
