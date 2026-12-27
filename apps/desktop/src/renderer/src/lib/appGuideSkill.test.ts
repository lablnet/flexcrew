import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { launchablePanes } from './layout/paneCatalog.js';

/**
 * The built-in `flexcrew-app` skill tells agents what the app offers (core
 * `packages/core/skills/flexcrew-app/SKILL.md`). A Settings section or a pane added here without a
 * line there would leave agents unaware of it, so this fails until the skill names it.
 */
const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, '../../../../../..');
const skill = readFileSync(join(repo, 'packages/core/skills/flexcrew-app/SKILL.md'), 'utf8');
const settingsPage = readFileSync(join(here, '../components/settings/SettingsPage.tsx'), 'utf8');

/** The names of the Settings sections, as SettingsPage.tsx lists them (`{ id: '…', name: '…' }`). */
const settingsNames = [...settingsPage.matchAll(/\{\s*id:\s*'[^']+',\s*name:\s*'([^']+)'/g)].map(match => match[1]);

describe('the flexcrew-app skill and the desktop', () => {
  it('reads the Settings sections from the page', () => {
    expect(settingsNames.length).toBeGreaterThan(15);
  });

  it('names every Settings section', () => {
    expect(settingsNames.filter(name => !skill.includes(`**${name}**`))).toEqual([]);
  });

  it('names every pane a Code or Cowork chat can open', () => {
    const labels = new Set([...launchablePanes('code'), ...launchablePanes('cowork')].map(pane => pane.label));
    expect([...labels].filter(label => !skill.includes(`**${label}**`))).toEqual([]);
  });
});
