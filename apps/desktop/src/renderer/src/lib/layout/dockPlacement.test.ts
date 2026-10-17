import { describe, expect, it } from 'vitest';
import { dockPlacement } from './dockPlacement.js';

const base = { agentMode: 'build' as const, mainView: 'code', open: [], popped: [], panelOpen: true };

describe('dockPlacement', () => {
  it('shows the dock of a Code or Cowork chat while its page is in front', () => {
    expect(dockPlacement({ ...base, open: ['files'] })).toMatchObject({ available: true, mounted: true, shown: true, panes: ['files'] });
    expect(dockPlacement({ ...base, agentMode: 'cowork', mainView: 'cowork', open: ['plan'] })).toMatchObject({ available: true, shown: true });
    // Open with nothing in it, the panel lists what can be opened; closed, it is not there at all.
    expect(dockPlacement({ ...base })).toMatchObject({ available: true, mounted: true, shown: true, panes: [] });
    expect(dockPlacement({ ...base, panelOpen: false })).toMatchObject({ available: true, mounted: false, shown: false });
  });

  it('hides a closed panel but keeps its panes mounted', () => {
    expect(dockPlacement({ ...base, open: ['files'], panelOpen: false })).toMatchObject({ mounted: true, shown: false });
  });

  it('keeps the dock mounted, and its panes docked, behind another page of the same chat', () => {
    const away = dockPlacement({ ...base, mainView: 'schedule', open: ['files', 'terminal'] });
    expect(away).toMatchObject({ available: false, mounted: true, shown: false });
    expect(away.isDocked('files')).toBe(true);
    expect(away.isDocked('changes')).toBe(false);
  });

  it('counts a pane in its own window as docked only with the chat\'s page', () => {
    expect(dockPlacement({ ...base, popped: ['plan'] }).isDocked('plan')).toBe(true);
    expect(dockPlacement({ ...base, mainView: 'schedule', popped: ['plan'] }).isDocked('plan')).toBe(false);
  });

  it('has no dock in other chats, and no Timeline or Tests outside Code chats', () => {
    expect(dockPlacement({ ...base, agentMode: 'finance', mainView: 'finance', open: ['plan'] })).toMatchObject({ available: false, mounted: false, shown: false });
    expect(dockPlacement({ ...base, agentMode: 'cowork', mainView: 'cowork', open: ['schedule', 'project'] }).panes).toEqual(['schedule']);
    expect(dockPlacement({ ...base, open: ['schedule'] }).panes).toEqual([]);
    const cowork = dockPlacement({ ...base, agentMode: 'cowork', mainView: 'cowork', open: ['timeline', 'tests', 'plan'] });
    expect(cowork.panes).toEqual(['plan']);
    expect(cowork.isDocked('timeline')).toBe(false);
  });

  it('keeps project indexing controls beside Code chats only', () => {
    expect(dockPlacement({ ...base, open: ['project'] }).panes).toEqual(['project']);
    expect(dockPlacement({ ...base, agentMode: 'cowork', mainView: 'cowork', open: ['project'] }).panes).toEqual([]);
  });
});
