import { describe, expect, it } from 'vitest';
import { NO_PROJECT, chatsInScope, financeChatNames, folderName, openChatPlace, latestChatOf, listProjects, projectHeader, projectKeyOf, projectKind, type ProjectContext } from './chatProjects.js';

const chat = (name: string, updatedAt: string, archived = false) => ({ name, updatedAt, archived });
const base: ProjectContext = { tab: 'code', places: {}, coworkProjects: [], titleOf: name => name };

describe('projectKind', () => {
  it('knows which kinds of chat have projects', () => {
    expect(['code', 'design', 'diagram'].map(tab => projectKind(tab as 'code'))).toEqual(['folder', 'folder', 'folder']);
    expect(projectKind('cowork')).toBe('cowork');
    expect(projectKind('finance')).toBe('finance');
    expect([projectKind('chat'), projectKind('datahub')]).toEqual(['none', 'none']);
  });
});

describe('projectKeyOf', () => {
  it('uses the recorded folder, and nothing for an unknown chat', () => {
    const ctx = { ...base, places: { 'code-1': { folder: '/work/shop' } } };
    expect(projectKeyOf('code-1', ctx)).toBe('folder:/work/shop');
    expect(projectKeyOf('code-2', ctx)).toBe(NO_PROJECT);
  });

  it('uses where the open chat works now, over what was recorded', () => {
    const ctx = { ...base, places: { 'code-1': { folder: '/work/old' } }, open: { name: 'code-1', folder: '/work/new' } };
    expect(projectKeyOf('code-1', ctx)).toBe('folder:/work/new');
    expect(projectKeyOf('code-1', { ...ctx, open: { name: 'code-1', folder: null } })).toBe(NO_PROJECT);
  });

  it('keeps a worktree chat under its repository and a remote chat under its machine', () => {
    const ctx = {
      ...base,
      places: { 'code-w': { folder: '/work/shop', worktree: true }, 'code-r': { folder: '/srv/app', machine: 'box' } },
      open: { name: 'code-w', folder: '/work/shop/.flexcrew/worktrees/x' },
    };
    expect(projectKeyOf('code-w', ctx)).toBe('folder:/work/shop');
    expect(projectKeyOf('code-r', ctx)).toBe('remote:box:/srv/app');
  });

  it('puts a Cowork project chat under its project, and a loose chat under the one project that owns its folder', () => {
    const ctx: ProjectContext = {
      ...base, tab: 'cowork',
      coworkProjects: [{ id: 'p1', name: 'Launch', workDir: '/docs/launch' }, { id: 'p2', name: 'Ops', workDir: '/docs/shared' }, { id: 'p3', name: 'Ops 2', workDir: '/docs/shared' }],
      places: { 'cowork-100': { folder: '/docs/launch' }, 'cowork-200': { folder: '/docs/shared' }, 'cowork-300': { folder: '/docs/else' } },
    };
    expect(projectKeyOf('cowork-p1', ctx)).toBe('cowork:p1');
    expect(projectKeyOf('cowork-100', ctx)).toBe('cowork:p1');
    expect(projectKeyOf('cowork-200', ctx)).toBe('folder:/docs/shared');
    expect(projectKeyOf('cowork-300', ctx)).toBe('folder:/docs/else');
    expect(projectKeyOf('cowork-400', ctx)).toBe(NO_PROJECT);
  });

  it('gives every Finance chat its own workspace and other kinds none', () => {
    expect(projectKeyOf('finance-a', { ...base, tab: 'finance' })).toBe('finance:finance-a');
    expect(projectKeyOf('chat-1', { ...base, tab: 'chat', places: { 'chat-1': { folder: '/x' } } })).toBe(NO_PROJECT);
  });
});

describe('listProjects', () => {
  const sessions = [chat('code-1', '2026-01-03'), chat('code-2', '2026-01-05'), chat('code-3', '2026-01-04'), chat('code-4', '2026-01-09'), chat('code-5', '2026-01-01', true)];
  const ctx: ProjectContext = {
    ...base,
    places: { 'code-1': { folder: '/work/shop' }, 'code-2': { folder: '/work/shop' }, 'code-3': { folder: '/other/blog' }, 'code-5': { folder: '/old/gone' } },
    open: { name: 'code-1', folder: '/work/shop' },
  };

  it('lists projects newest first with their chat counts, chats without a folder last, archived-only projects left out', () => {
    expect(listProjects(sessions, ctx).map(p => [p.key, p.name, p.count])).toEqual([
      ['folder:/work/shop', 'shop', 2],
      ['folder:/other/blog', 'blog', 1],
      [NO_PROJECT, 'No folder', 1],
    ]);
  });

  it('lists the open chat\'s project before it has a saved chat', () => {
    const projects = listProjects(sessions, { ...ctx, open: { name: 'code-new', folder: '/work/fresh' } });
    expect(projects.find(p => p.key === 'folder:/work/fresh')).toMatchObject({ name: 'fresh', count: 0 });
  });

  it('tells two folders with the same name apart by their parent', () => {
    const twins = { ...ctx, places: { 'code-1': { folder: '/work/app' }, 'code-2': { folder: '/home/app' } }, open: undefined };
    expect(listProjects(sessions.slice(0, 2), twins).map(p => p.name).sort()).toEqual(['app · home', 'app · work']);
  });

  it('names remote folders with their machine and Finance workspaces by title', () => {
    const remote = { ...base, places: { 'code-1': { folder: '/srv/app', machine: 'box' } } };
    expect(listProjects([chat('code-1', '2026-01-01')], remote)[0]).toMatchObject({ name: 'app (box)', detail: 'box: /srv/app' });
    const finance: ProjectContext = { ...base, tab: 'finance', titleOf: () => 'Household' };
    expect(listProjects([chat('finance-a', '2026-01-01')], finance)[0]).toMatchObject({ key: 'finance:finance-a', name: 'Household' });
    expect(listProjects([chat('chat-1', '2026-01-01')], { ...base, tab: 'chat' })).toEqual([]);
  });
});

describe('chatsInScope', () => {
  const sessions = [chat('code-1', '2026-01-03'), chat('code-2', '2026-01-05'), chat('code-3', '2026-01-04')];
  const ctx: ProjectContext = { ...base, places: { 'code-1': { folder: '/a' }, 'code-2': { folder: '/a' }, 'code-3': { folder: '/b' } }, open: { name: 'code-1', folder: '/a' } };

  it('narrows to the open chat\'s project, unless all chats are asked for', () => {
    expect(chatsInScope(sessions, ctx, false).map(s => s.name)).toEqual(['code-1', 'code-2']);
    expect(chatsInScope(sessions, ctx, true)).toHaveLength(3);
  });

  it('does not narrow Finance, kinds without projects, or a list with no open chat', () => {
    expect(chatsInScope(sessions, { ...ctx, tab: 'finance' }, false)).toHaveLength(3);
    expect(chatsInScope(sessions, { ...ctx, tab: 'datahub' }, false)).toHaveLength(3);
    expect(chatsInScope(sessions, { ...ctx, open: undefined }, false)).toHaveLength(3);
  });
});

describe('latestChatOf', () => {
  it('picks the newest chat of a project and an archived one only when there is no other', () => {
    const ctx: ProjectContext = { ...base, places: { 'code-1': { folder: '/a' }, 'code-2': { folder: '/a' }, 'code-3': { folder: '/a' }, 'code-4': { folder: '/b' } } };
    const sessions = [chat('code-1', '2026-01-03'), chat('code-2', '2026-01-05'), chat('code-3', '2026-01-09', true), chat('code-4', '2026-01-02', true)];
    expect(latestChatOf(sessions, ctx, 'folder:/a')?.name).toBe('code-2');
    expect(latestChatOf(sessions, ctx, 'folder:/b')?.name).toBe('code-4');
    expect(latestChatOf(sessions, ctx, 'folder:/c')).toBeUndefined();
  });
});

describe('projectHeader', () => {
  const ctx: ProjectContext = { ...base, places: { 'code-1': { folder: '/work/shop' } }, open: { name: 'code-1', folder: '/work/shop' } };
  const projects = listProjects([chat('code-1', '2026-01-03')], ctx);

  it('names the open chat\'s project', () => {
    expect(projectHeader(projects, ctx, false)).toEqual({ title: 'shop', detail: '/work/shop', hasSwitcher: true, currentKey: 'folder:/work/shop' });
  });

  it('says All folders (All projects in Cowork) when every project is listed', () => {
    expect(projectHeader(projects, ctx, true)).toMatchObject({ title: 'All folders', hasSwitcher: true, currentKey: null });
    expect(projectHeader(projects, { ...ctx, tab: 'cowork' }, true)).toMatchObject({ title: 'All projects', currentKey: null });
  });

  it('has nothing to switch for chats without projects', () => {
    expect(projectHeader([], { ...base, tab: 'chat' }, false)).toMatchObject({ title: 'All chats', hasSwitcher: false });
  });

  it('keeps naming the open Finance workspace, whatever the list shows', () => {
    const finance: ProjectContext = { ...base, tab: 'finance', titleOf: () => 'Household', open: { name: 'finance-a' } };
    expect(projectHeader(listProjects([chat('finance-a', '2026-01-01')], finance), finance, true)).toMatchObject({ title: 'Household', currentKey: 'finance:finance-a' });
  });
});

describe('folderName', () => {
  it('reads the last part of POSIX and Windows paths', () => {
    expect(folderName('/work/shop/')).toBe('shop');
    expect(folderName('C:\\work\\shop')).toBe('shop');
  });
});

describe('openChatPlace', () => {
  const state = { codeWorkspaceFolder: '/work/shop', designWorkspaceFolder: '/work/design', diagramWorkspaceFolder: null, coworkWorkspaceFolder: '/docs' };
  it('reads the folder of the kind of chat that is listed', () => {
    expect(openChatPlace('code', { ...state, worktree: { enabled: true } })).toEqual({ folder: '/work/shop', worktree: true });
    expect(openChatPlace('design', state)).toEqual({ folder: '/work/design' });
    expect(openChatPlace('diagram', state)).toEqual({ folder: null });
    expect(openChatPlace('cowork', state)).toEqual({ folder: '/docs' });
    expect(openChatPlace('finance', state)).toEqual({});
  });
  it('reads the machine of a chat that works elsewhere', () => {
    expect(openChatPlace('code', { ...state, remote: { machine: 'box', folder: '/srv/app' } })).toEqual({ folder: '/srv/app', machine: 'box', worktree: false });
  });
});

describe('financeChatNames', () => {
  it('names each workspace\'s chat after the workspace', () => {
    expect(financeChatNames([{ id: 'a1', name: 'Household' }, { id: 'b2', name: 'Shop' }])).toEqual({ 'finance-a1': 'Household', 'finance-b2': 'Shop' });
  });
});

describe('Server chats', () => {
  const server: ProjectContext = {
    ...base,
    tab: 'server',
    places: { 'server-1': { folder: '/home/deploy', machine: 'Web box' }, 'server-2': { folder: '/root', machine: 'DB box' }, 'server-3': {} },
  };

  it('are grouped by machine, with chats that have none yet apart', () => {
    expect(projectKind('server')).toBe('machine');
    expect(projectKeyOf('server-1', server)).toBe('machine:Web box');
    expect(projectKeyOf('server-3', server)).toBe(NO_PROJECT);
    const projects = listProjects([chat('server-1', '2026-12-02'), chat('server-2', '2026-12-01'), chat('server-3', '2026-11-30')], server);
    expect(projects.map(project => project.name)).toEqual(['Web box', 'DB box', 'No machine']);
  });

  it('take the open chat\'s machine from the app state', () => {
    expect(openChatPlace('server', { remote: { machine: 'Web box', folder: '/home/deploy' } })).toEqual({ folder: '/home/deploy', machine: 'Web box' });
    expect(openChatPlace('server', {})).toEqual({});
  });

  it('offer every machine, narrowing the list to one', () => {
    const header = projectHeader(listProjects([chat('server-1', '2026-12-02')], server), { ...server, open: { name: 'server-1', machine: 'Web box', folder: '/home/deploy' } }, true);
    expect(header.title).toBe('All machines');
  });
});
