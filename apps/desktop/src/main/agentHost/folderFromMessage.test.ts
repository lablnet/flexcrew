import { describe, expect, it, vi } from 'vitest';
import type { DesktopAgentState } from '../../shared/types/agent.js';
import { createFolderFromMessage } from './folderFromMessage.js';

const folder = 'H:\\code\\self\\apexevo';
const probe = { windows: true, home: 'C:\\Users\\me', folder: (candidate: string) => (candidate.toLowerCase() === folder.toLowerCase() ? folder : null) };

function setup(state: Partial<DesktopAgentState> = {}, setCodeWorkspace = vi.fn(async () => undefined)) {
  const notify = vi.fn();
  const full = { agentMode: 'build', codeWorkspaceFolder: null, processing: false, messages: [], ...state } as unknown as DesktopAgentState;
  const adopt = createFolderFromMessage({ readState: () => full, setCodeWorkspace, notify, probe });
  return { adopt, setCodeWorkspace, notify };
}

describe('createFolderFromMessage', () => {
  it('opens the folder named in the first message of a Code chat without one, and says so', async () => {
    const { adopt, setCodeWorkspace, notify } = setup();
    expect(await adopt(`review ${folder} and run it`)).toBe(folder);
    expect(setCodeWorkspace).toHaveBeenCalledWith(folder);
    expect(notify.mock.calls[0][0]).toContain(folder);
  });

  it('leaves every other chat alone', async () => {
    const cases: Partial<DesktopAgentState>[] = [
      { codeWorkspaceFolder: 'H:\\code' },
      { agentMode: 'cowork' },
      { messages: [{ id: '1', role: 'user', content: 'hi', kind: 'text', timestamp: '' }] },
      { processing: true },
      { remote: { machine: 'box', folder: '/srv' } },
      { worktree: { enabled: true } as DesktopAgentState['worktree'] },
    ];
    for (const state of cases) {
      const { adopt, setCodeWorkspace } = setup(state);
      expect(await adopt(`review ${folder}`)).toBeNull();
      expect(setCodeWorkspace).not.toHaveBeenCalled();
    }
  });

  it('ignores slash commands and messages that name no existing folder', async () => {
    const { adopt, setCodeWorkspace } = setup();
    expect(await adopt(`/init ${folder}`)).toBeNull();
    expect(await adopt('review H:\\nowhere')).toBeNull();
    expect(setCodeWorkspace).not.toHaveBeenCalled();
  });

  it('never stops the message when the folder cannot be opened', async () => {
    const { adopt, notify } = setup({}, vi.fn(async () => { throw new Error('busy'); }));
    expect(await adopt(`review ${folder}`)).toBeNull();
    expect(notify).not.toHaveBeenCalled();
  });
});
