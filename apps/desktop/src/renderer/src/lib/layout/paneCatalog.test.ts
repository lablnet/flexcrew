import { describe, expect, it } from 'vitest';
import { PANE_IDS } from './paneLayout.js';
import { launchablePanes, launcherGroups, paneAllowed } from './paneCatalog.js';

describe('pane catalog', () => {
  it('offers Code chats the project panes and Cowork chats the schedule, never the other way round', () => {
    const code = launchablePanes('code').map(entry => entry.id);
    const cowork = launchablePanes('cowork').map(entry => entry.id);
    expect(code).toEqual(expect.arrayContaining(['explorer', 'project', 'tests', 'timeline', 'sidechat']));
    expect(code).not.toContain('schedule');
    expect(cowork).toEqual(expect.arrayContaining(['explorer', 'schedule', 'deliverables', 'sidechat']));
    expect(code).not.toContain('deliverables');
    for (const pane of ['project', 'tests', 'timeline']) expect(cowork).not.toContain(pane);
  });

  it('lists a pane once and only panes the dock knows', () => {
    const ids = launchablePanes('code').map(entry => entry.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(PANE_IDS).toContain(id);
  });

  it('agrees with what the dock allows', () => {
    expect(paneAllowed('schedule', 'code')).toBe(false);
    expect(paneAllowed('project', 'cowork')).toBe(false);
    expect(paneAllowed('plan', 'cowork')).toBe(true);
  });

  it('groups the entries and drops an empty group', () => {
    const groups = launcherGroups(launchablePanes('code'));
    expect(groups.map(group => group.id)).toEqual(['workspace', 'tools', 'assist']);
    expect(launcherGroups(launchablePanes('code').filter(entry => entry.group === 'tools')).map(group => group.id)).toEqual(['tools']);
  });
});
