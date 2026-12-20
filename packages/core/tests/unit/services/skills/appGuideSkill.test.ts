import * as fs from 'fs';
import * as path from 'path';
import { describe, expect, it } from 'vitest';
import { BUILTIN_COMMANDS } from '../../../../src/commands/index.js';
import { APP_GUIDE_SKILL, buildFlexCrewGlobalSkill } from '../../../../src/services/skills/GlobalSkillBuilder.js';
import { parseSkillDocument } from '../../../../src/services/skills/SkillParser.js';
import { defaultBuiltinSkillsDir } from '../../../../src/services/skills/SkillRegistry.js';

/**
 * The app guide is how agents learn what FlexCrew offers (review item 1.16: an agent sent the user
 * to hand-edit mcp.json because it did not know Settings → Connectors). It must not drift from the
 * app: every slash command is named in it. The desktop test does the same for Settings and panes.
 */
const text = fs.readFileSync(path.join(defaultBuiltinSkillsDir(), APP_GUIDE_SKILL, 'SKILL.md'), 'utf8');

describe('the flexcrew-app skill', () => {
  it('is a valid skill for the primary agents', () => {
    const skill = parseSkillDocument(text);
    expect(skill.name).toBe(APP_GUIDE_SKILL);
    expect(skill.description.length).toBeGreaterThan(40);
    for (const role of ['coding', 'cowork', 'chat']) expect(skill.agents).toContain(role);
  });

  it('names every built-in slash command', () => {
    const missing = BUILTIN_COMMANDS.map(command => command.name).filter(name => name && !text.includes(`\`/${name}\``));
    expect(missing).toEqual([]);
  });

  it('sends people to Settings → Connectors for connected apps', () => {
    expect(text).toContain('**Connectors**');
    expect(text).toContain('Connector Catalog');
  });
});

describe('the FlexCrew guide', () => {
  it('tells an agent with skill tools to load the app guide for questions about FlexCrew', () => {
    // The coding role has the skill tools.
    const guide = buildFlexCrewGlobalSkill('coding');
    expect(guide).toContain(`\`${APP_GUIDE_SKILL}\``);
    expect(guide).toContain('only when a tool result says so');
  });
});
