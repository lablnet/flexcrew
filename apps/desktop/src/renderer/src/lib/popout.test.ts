import { describe, expect, it } from 'vitest';
import { PANE_IDS } from './layout/paneLayout.js';
import { POPOUT_PANES, canPopOut } from './popout.js';

describe('pop-out panes', () => {
  it('allows only panes that are plain content', () => {
    for (const pane of ['plan', 'tasks', 'chat'] as const) expect(canPopOut(pane)).toBe(true);
    expect(canPopOut('browser')).toBe(false);
    for (const pane of ['plan', 'tasks', 'chat', 'terminal', 'changes', 'timeline', 'files'] as const) expect(canPopOut(pane)).toBe(true);
  });
  it('only names panes the dock knows', () => {
    for (const pane of POPOUT_PANES) expect(PANE_IDS).toContain(pane);
  });
});
