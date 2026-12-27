import { localRepoAccess, remoteRepoAccess, type RepoAccess } from '@flexcrew/core/services/remote/repoAccess.js';
import { spawnSyncRemote } from '@flexcrew/core/services/remote/remoteIo.js';
import { sshOptionsFor } from '@flexcrew/core/services/remote/askpass.js';
import { openWorkspaceFile, saveWorkspaceFile, type EditableFileScope, type OpenedFile, type SaveResult } from '@flexcrew/core/services/workspace/fileEditing.js';
import { isProtectedSkillPath } from '@flexcrew/core/services/skills/SkillProtection.js';
import { desktopSettings } from '../settings/settingsService.js';
import type { AgentMode } from '@flexcrew/core/types/agent.js';
import {
  getStorageProvider,
  listFolderContents,
  coworkSessionName,
  isCoworkSessionName,
  buildCoworkProjectSystemPrompt,
  getCoworkWorkspaceFolder,
  getCoworkConnectedDirs,
  clearCoworkWorkspace,
  setCoworkWorkspaceFolder,
  setCoworkWorkspaceFolders,
  getCodeWorkspaceFolder,
  setCodeWorkspaceFolder,
  getDesignWorkspaceFolder,
  setDesignWorkspaceFolder,
  getDiagramWorkspaceFolder,
  setDiagramWorkspaceFolder,
} from '@flexcrew/core';
import type { DesktopAgentState } from '../../shared/types.js';
import type { CoworkProject, CoworkProjectSource } from '@flexcrew/core/types/cowork.js';
import {
defaultSessionName,
freshSessionName,isCodeSessionName,
isDesignSessionName,
isDiagramSessionName,
} from '@flexcrew/core/utils/sessionNames.js';
import { getDesktopAppRoot } from '../desktopPaths.js';
import { extractTextContent } from '@flexcrew/core/utils/messageContent.js';
import {
listGlobalCoworkProjects,
saveGlobalCoworkProject,
deleteGlobalCoworkProject,
setGlobalLastCoworkProjectId
} from '../desktopGlobalStore.js';
import * as path from 'path';
import * as fs from 'fs';

import type { DesktopSessionState,InitAgentOverrides } from './session.js';

interface WorkspaceDependencies {
  agentSession: DesktopSessionState;
  initAgent(root?: string, name?: string, mode?: AgentMode, overrides?: InitAgentOverrides): Promise<DesktopAgentState>;
  requestCoworkFolderPermission(folder: string): Promise<boolean>;
  readState(): DesktopAgentState;
  pushState(): void;
  assertWorkspaceIdle(): void;
}

export function createDesktopWorkspaces({
  agentSession, initAgent, requestCoworkFolderPermission, readState, pushState, assertWorkspaceIdle,
}: WorkspaceDependencies) {
  function hasWorkspaceFolder(mode: AgentMode): boolean {
    if (mode === 'cowork') return !!effectiveCoworkFolders().primary;
    if (mode === 'build') return !!getCodeWorkspaceFolder();
    if (mode === 'design') return !!getDesignWorkspaceFolder();
    return true;
  }

  function sameDir(a: string, b: string): boolean {
    return path.resolve(a) === path.resolve(b);
  }

  function listHasDir(dirs: string[], target: string): boolean {
    const resolved = path.resolve(target);
    return dirs.some((d) => path.resolve(d) === resolved);
  }

  /** Keep persisted store aligned with the active cowork session when needed. */
  function syncCoworkStoreFromConfigIfNeeded(): void {
    if (getCoworkWorkspaceFolder()) return;
    if (agentSession.config?.agentMode !== 'cowork') return;
    const root = path.resolve(agentSession.config.projectRoot);
    const desktopRoot = path.resolve(getDesktopAppRoot());
    if (root === desktopRoot) return;
    setCoworkWorkspaceFolders(root, agentSession.config.connectedDirs ?? []);
  }

  function effectiveCoworkFolders(): { primary: string | null; connected: string[] } {
    syncCoworkStoreFromConfigIfNeeded();
    const primary = getCoworkWorkspaceFolder();
    const connected = getCoworkConnectedDirs().filter((d) => !primary || !sameDir(d, primary));
    return { primary, connected };
  }

  function mergeAppendSystemPrompt(
    base: string | undefined,
    projectPrompt: string | undefined
  ): string | undefined {
    const merged = [base, projectPrompt].filter(Boolean).join('\n\n');
    return merged || undefined;
  }

  async function setCoworkWorkspaces(
    folders: string[],
    options?: { freshSession?: boolean }
  ): Promise<DesktopAgentState> {
    assertWorkspaceIdle();
    if (folders.length === 0) throw new Error('No folder selected');

    const primary = path.resolve(folders[0]!);
    const connected = folders
      .slice(1)
      .map((f) => path.resolve(f))
      .filter((f) => f !== primary);

    for (const folder of [primary, ...connected]) {
      const allowed = await requestCoworkFolderPermission(folder);
      if (!allowed) {
        if (!agentSession.boot || !agentSession.config) throw new Error('Agent not initialized');
        return readState();
      }
    }

    assertWorkspaceIdle();
    setCoworkWorkspaceFolders(primary, connected);

    const freshSession = options?.freshSession ?? true;
    const session = freshSession
      ? freshSessionName('cowork')
      : agentSession.config?.sessionName && isCoworkSessionName(agentSession.config.sessionName)
        ? agentSession.config.sessionName
        : freshSessionName('cowork');
    const fresh = desktopSettings.agentConfig(primary);
    const persistedConnected = getCoworkConnectedDirs();

    return initAgent(primary, session, 'cowork', {
      coworkProjectId: undefined,
      appendSystemPrompt: fresh.appendSystemPrompt ?? '',
      connectedDirs: persistedConnected,
    });
  }

  async function setCoworkWorkspace(folder: string): Promise<DesktopAgentState> {
    assertWorkspaceIdle();
    const resolved = path.resolve(folder);

    if (agentSession.boot && agentSession.config && agentSession.config.agentMode === 'cowork') {
      const allowed = await requestCoworkFolderPermission(resolved);
      if (!allowed) {
        return readState();
      }
      assertWorkspaceIdle();
      setCoworkWorkspaceFolder(resolved);
      const fast = applyWorkspaceRootInPlace(resolved, 'cowork');
      if (fast) return fast;
    }

    return setCoworkWorkspaces([folder], { freshSession: true });
  }

  async function addCoworkFolders(folders: string[]): Promise<DesktopAgentState> {
    if (folders.length === 0) throw new Error('No folder selected');

    const incoming = folders.map((f) => path.resolve(f));
    const { primary, connected } = effectiveCoworkFolders();

    if (!primary) {
      return setCoworkWorkspaces(incoming, { freshSession: false });
    }

    const merged: string[] = [];
    const seen = new Set<string>();
    for (const dir of [primary, ...connected, ...incoming]) {
      const resolved = path.resolve(dir);
      if (seen.has(resolved)) continue;
      seen.add(resolved);
      merged.push(resolved);
    }

    return setCoworkWorkspaces(merged, { freshSession: false });
  }

  async function applyCoworkFoldersWithoutSessionReset(
    primary: string,
    connected: string[]
  ): Promise<DesktopAgentState> {
    return setCoworkWorkspaces([primary, ...connected], { freshSession: false });
  }

  async function removeCoworkFolder(folderPath: string): Promise<DesktopAgentState> {
    assertWorkspaceIdle();
    if (!agentSession.config || !agentSession.boot) throw new Error('Agent not initialized');

    const resolved = path.resolve(folderPath);
    const { primary, connected } = effectiveCoworkFolders();

    if (!primary) {
      return readState();
    }

    if (sameDir(resolved, primary)) {
      if (connected.length === 0) {
        clearCoworkWorkspace();
        const session = agentSession.config.sessionName && isCoworkSessionName(agentSession.config.sessionName)
          ? agentSession.config.sessionName
          : freshSessionName('cowork');
        const fresh = desktopSettings.agentConfig(getDesktopAppRoot());
        return initAgent(getDesktopAppRoot(), session, 'cowork', {
          coworkProjectId: undefined,
          appendSystemPrompt: fresh.appendSystemPrompt ?? '',
          connectedDirs: [],
        });
      }
      const [newPrimary, ...rest] = connected;
      return applyCoworkFoldersWithoutSessionReset(newPrimary!, rest);
    }

    if (!listHasDir(connected, resolved)) {
      throw new Error('Folder is not in the workspace');
    }

    return applyCoworkFoldersWithoutSessionReset(
      primary,
      connected.filter((d) => !sameDir(d, resolved))
    );
  }

  async function setCoworkPrimaryFolder(folderPath: string): Promise<DesktopAgentState> {
    if (!agentSession.config || !agentSession.boot) throw new Error('Agent not initialized');

    const resolved = path.resolve(folderPath);
    const { primary, connected } = effectiveCoworkFolders();

    if (!primary) throw new Error('No workspace folder set');
    if (sameDir(resolved, primary)) {
      return readState();
    }

    const all = [primary, ...connected];
    if (!listHasDir(all, resolved)) {
      throw new Error('Folder is not in the workspace');
    }

    const newConnected = all
      .filter((d) => !sameDir(d, resolved))
      .map((d) => path.resolve(d));

    return applyCoworkFoldersWithoutSessionReset(resolved, newConnected);
  }

  function applyWorkspaceRootInPlace(resolved: string, mode: AgentMode): DesktopAgentState | null {
    if (!agentSession.boot || !agentSession.config || agentSession.config.agentMode !== mode) return null;
    agentSession.config.projectRoot = resolved;
    if (agentSession.boot.agent.workspace) {
      agentSession.boot.agent.workspace.root = resolved;
    }
    const fresh = desktopSettings.agentConfig(resolved);
    if (fresh.appendSystemPrompt) {
      agentSession.config.appendSystemPrompt = fresh.appendSystemPrompt;
    }
    pushState();
    return readState();
  }

  async function setCodeWorkspace(folder: string): Promise<DesktopAgentState> {
    assertWorkspaceIdle();
    const resolved = path.resolve(folder);
    setCodeWorkspaceFolder(resolved);

    const fast = applyWorkspaceRootInPlace(resolved, 'build');
    if (fast) return fast;

    const session =
      agentSession.config?.sessionName && isCodeSessionName(agentSession.config.sessionName)
        ? agentSession.config.sessionName
        : agentSession.lastSessions.build ?? defaultSessionName('build');

    return initAgent(resolved, session, 'build', {
      coworkProjectId: undefined,
      appendSystemPrompt: desktopSettings.agentConfig(resolved).appendSystemPrompt,
      connectedDirs: [],
    });
  }

  async function setDesignWorkspace(folder: string): Promise<DesktopAgentState> {
    assertWorkspaceIdle();
    const resolved = path.resolve(folder);
    setDesignWorkspaceFolder(resolved);

    const fast = applyWorkspaceRootInPlace(resolved, 'design');
    if (fast) return fast;

    const session =
      agentSession.config?.sessionName && isDesignSessionName(agentSession.config.sessionName)
        ? agentSession.config.sessionName
        : agentSession.lastSessions.design ?? defaultSessionName('design');

    return initAgent(resolved, session, 'design', {
      coworkProjectId: undefined,
      appendSystemPrompt: desktopSettings.agentConfig(resolved).appendSystemPrompt,
      connectedDirs: [],
    });
  }

  async function setDiagramWorkspace(folder: string): Promise<DesktopAgentState> {
    assertWorkspaceIdle();
    const resolved = path.resolve(folder);
    setDiagramWorkspaceFolder(resolved);

    const fast = applyWorkspaceRootInPlace(resolved, 'diagram');
    if (fast) return fast;

    const session =
      agentSession.config?.sessionName && isDiagramSessionName(agentSession.config.sessionName)
        ? agentSession.config.sessionName
        : agentSession.lastSessions.diagram ?? defaultSessionName('diagram');

    return initAgent(resolved, session, 'diagram', {
      coworkProjectId: undefined,
      appendSystemPrompt: desktopSettings.agentConfig(resolved).appendSystemPrompt,
      connectedDirs: [],
    });
  }

  async function applyWorkspaceFolder(
    mode: AgentMode,
    folder: string,
  ): Promise<DesktopAgentState> {
    if (mode === 'build') return setCodeWorkspace(folder);
    if (mode === 'design') return setDesignWorkspace(folder);
    if (mode === 'diagram') return setDiagramWorkspace(folder);
    if (mode === 'cowork') return setCoworkWorkspace(folder);
    throw new Error(`Unsupported workspace mode: ${mode}`);
  }

  async function addConnectedFolders(folders: string[]): Promise<DesktopAgentState> {
    return addCoworkFolders(folders);
  }

  async function selectCoworkProject(projectId: string): Promise<DesktopAgentState> {
    assertWorkspaceIdle();
    const project = listGlobalCoworkProjects().find((p) => p.id === projectId);
    if (!project) throw new Error(`Cowork project not found: ${projectId}`);

    saveGlobalCoworkProject({ ...project, updatedAt: new Date().toISOString() });
    setGlobalLastCoworkProjectId(projectId);

    const explicitWorkDir = project.workDir ? path.resolve(project.workDir) : null;
    const workspace = explicitWorkDir ?? getCoworkWorkspaceFolder();

    if (!workspace) {
      if (!agentSession.config || !agentSession.boot) throw new Error('Agent not initialized');
      agentSession.config.coworkProjectId = projectId;
      pushState();
      return readState();
    }

    if (explicitWorkDir) {
      const allowed = await requestCoworkFolderPermission(explicitWorkDir);
      if (!allowed && agentSession.boot && agentSession.config) {
        return readState();
      }
      setCoworkWorkspaceFolder(explicitWorkDir);
    }

    const envConfig = desktopSettings.agentConfig(workspace);
    const appendSystemPrompt = mergeAppendSystemPrompt(
      envConfig.appendSystemPrompt,
      buildCoworkProjectSystemPrompt(workspace, project)
    );

    return initAgent(workspace, coworkSessionName(projectId), 'cowork', {
      coworkProjectId: projectId,
      appendSystemPrompt,
      connectedDirs: [],
    });
  }

  function makeCoworkProject(
    partial: Pick<CoworkProject, 'name'> & Partial<CoworkProject>
  ): CoworkProject {
    const now = new Date().toISOString();
    const id = partial.id ?? `proj-${Date.now()}`;
    return {
      id,
      name: partial.name || `Project ${id.slice(-4)}`,
      description: partial.description,
      instructions: partial.instructions,
      workDir: partial.workDir,
      source: partial.source,
      pinned: partial.pinned ?? false,
      createdAt: partial.createdAt ?? now,
      updatedAt: now,
    };
  }

  async function createCoworkProject(
    name: string,
    options?: {
      description?: string;
      instructions?: string;
      workDir?: string;
      source?: CoworkProjectSource;
    }
  ): Promise<DesktopAgentState> {
    if (!agentSession.config) throw new Error('Agent not initialized');
    const defaultWorkDir = getCoworkWorkspaceFolder() ?? getDesktopAppRoot();
    const workDir = options?.workDir ? path.resolve(options.workDir) : defaultWorkDir;

    if (options?.workDir) {
      const allowed = await requestCoworkFolderPermission(workDir);
      if (!allowed) {
        return readState();
      }
      setCoworkWorkspaceFolder(workDir);
    }

    const project = makeCoworkProject({
      name,
      description: options?.description,
      instructions: options?.instructions,
      workDir,
      source: options?.source ?? 'scratch',
    });
    saveGlobalCoworkProject(project);
    return selectCoworkProject(project.id);
  }

  async function updateCoworkProject(project: CoworkProject): Promise<DesktopAgentState> {
    if (!agentSession.config) throw new Error('Agent not initialized');
    const existing = listGlobalCoworkProjects().find((p) => p.id === project.id);
    if (!existing) throw new Error(`Cowork project not found: ${project.id}`);

    saveGlobalCoworkProject({
      ...existing,
      ...project,
      updatedAt: new Date().toISOString(),
    });

    if (agentSession.config.coworkProjectId === project.id) {
      return selectCoworkProject(project.id);
    }
    pushState();
    return readState();
  }

  async function deleteCoworkProjectById(projectId: string): Promise<DesktopAgentState> {
    if (!agentSession.config || !agentSession.boot) throw new Error('Agent not initialized');
    deleteGlobalCoworkProject(projectId);

    if (agentSession.config.coworkProjectId === projectId) {
      const workspace = getCoworkWorkspaceFolder() ?? getDesktopAppRoot();
      return initAgent(workspace, `cowork-${Date.now()}`, 'cowork', {
        coworkProjectId: undefined,
        connectedDirs: [],
      });
    }
    pushState();
    return readState();
  }

  async function importCoworkFromChat(sessionName?: string): Promise<DesktopAgentState> {
    if (!agentSession.config) throw new Error('Agent not initialized');
    const workDir = getCoworkWorkspaceFolder() ?? getDesktopAppRoot();
    const chatSession = sessionName ?? agentSession.lastSessions.chat ?? undefined;

    let summary = 'Imported from Chat session.';
    if (chatSession) {
      const store = getStorageProvider(getDesktopAppRoot()).sessions;
      const loaded = await store.load(chatSession);
      if (loaded?.length) {
        const lines = loaded
          .filter((m) => m.getType() === 'human' || m.getType() === 'ai')
          .slice(-6)
          .map((m) => `${m.getType()}: ${extractTextContent(m.content).slice(0, 200)}`);
        summary = `Imported from chat session "${chatSession}":\n\n${lines.join('\n\n')}`;
      }
    }

    const name = `Imported ${new Date().toISOString().slice(0, 10)}`;
    return createCoworkProject(name, {
      description: 'Imported from Chat',
      instructions: summary,
      source: 'import',
      workDir,
    });
  }

  /** Change workspace folder for the active mode; preserves current session. */
  async function pickProjectRoot(folder: string): Promise<DesktopAgentState> {
    const mode = agentSession.config?.agentMode ?? 'build';

    if (mode === 'cowork') {
      return setCoworkWorkspace(folder);
    }

    if (mode === 'build') {
      return setCodeWorkspace(folder);
    }

    if (mode === 'design') {
      return setDesignWorkspace(folder);
    }

    if (mode === 'diagram') {
      return setDiagramWorkspace(folder);
    }

    if (!agentSession.boot || !agentSession.config) throw new Error('Agent not initialized');
    return readState();
  }

  /** List files inside a cowork/code workspace folder (for sidebar browser). */
  function listFolderFiles(
    rootDir: string,
    relativePath?: string
  ): DesktopAgentState['workspaceFiles'] {
    // Only a folder the app is showing may be listed; the renderer's string is not trusted.
    const root = resolveViewablePath(rootDir);
    return listFolderContents(root, relativePath ?? '').map((f) => ({
      name: f.name,
      path: f.path,
      type: f.type,
      isDirectory: f.isDirectory,
      rootDir: root,
    }));
  }

  /** Every folder the app may show files from: the open chat's folders and each mode's workspace. */
  function viewableRoots(): string[] {
    return [agentSession.config?.projectRoot, ...(agentSession.config?.connectedDirs ?? []),
      getCodeWorkspaceFolder(), getCoworkWorkspaceFolder(), ...getCoworkConnectedDirs(), getDesignWorkspaceFolder(), getDiagramWorkspaceFolder()]
      .filter((root): root is string => !!root && fs.existsSync(root)).map(root => fs.realpathSync(root));
  }

  /**
   * Scope for the editable file pane. Any viewable file opens; only files the open chat's own
   * workspace accepts (in scope, not ignored) may be written.
   */
  function editableScope(): EditableFileScope {
    const workspace = agentSession.boot?.agent.workspace;
    const remote = agentSession.config?.remote;
    // A chat on another machine edits only inside its folder there; the local roots are not its files.
    if (remote) return { roots: [remote.folder], isIgnored: file => !workspace || workspace.isIgnored(file) };
    return {
      roots: viewableRoots(),
      isBlocked: file => (isProtectedSkillPath(file) ? 'Protected skill files cannot be opened through the general file viewer.' : undefined),
      isIgnored: file => !workspace || workspace.isIgnored(file),
    };
  }

  /** Files whose pre-edit contents were already recorded since they were opened. */
  const snapshotted = new Set<string>();

  /** Open a file in the editable pane (contents, revision, and whether it may be edited). */
  function openEditableFile(filePath: unknown): OpenedFile {
    const file = openWorkspaceFile(editableScope(), filePath, undefined, fileAccess());
    snapshotted.delete(file.fullPath);
    return file;
  }

  /** Save an edit from the file pane; refused as a conflict when the file changed on disk. */
  function saveEditableFile(input: unknown): SaveResult {
    const request = (input && typeof input === 'object' ? input : {}) as { filePath?: unknown; content?: unknown; baseRevision?: unknown; override?: unknown };
    const agent = agentSession.boot?.agent;
    const access = fileAccess();
    return saveWorkspaceFile(editableScope(), {
      filePath: request.filePath,
      content: request.content,
      baseRevision: request.baseRevision,
      override: request.override === true,
      beforeWrite: (fullPath, previous) => {
        // One snapshot per time the file is opened keeps /rewind working without letting
        // auto-save push the agent's own snapshots out of the bounded store.
        if (!agent || snapshotted.has(fullPath)) return;
        snapshotted.add(fullPath);
        try {
          const relative = agent.workspace.path.relative(agent.workspace.root, fullPath);
          agent.editSnapshots.captureContents(`edited in file pane: ${relative}`, new Map([[relative, previous]]));
        } catch (error) {
          console.warn('Could not record an edit snapshot for a file-pane save:', error);
        }
      },
    }, access);
  }

  /** The disk the open chat's files are on: this computer's, or the machine it works on. */
  function fileAccess(): RepoAccess {
    const remote = agentSession.config?.remote;
    return remote ? remoteRepoAccess(spawnSyncRemote(remote.connection, () => sshOptionsFor(remote.connection))) : localRepoAccess;
  }

  /**
   * The real path of a file or folder inside a viewable root (symlinks resolved), or an error. The root itself counts,
   * so "show the project folder" works. Used by everything that hands a path from the renderer to the operating system.
   */
  function resolveViewablePath(filePath: unknown): string {
    if (typeof filePath !== 'string' || !filePath || filePath.length > 4096 || filePath.includes('\0')) throw new Error('Enter a valid workspace file path.');
    const roots = viewableRoots();
    const candidates = path.isAbsolute(filePath) ? [filePath] : roots.map(root => path.resolve(root, filePath));
    const resolved = candidates.filter(candidate => fs.existsSync(candidate)).map(candidate => fs.realpathSync(candidate))
      .find(candidate => roots.some(root => {
        if (candidate === root) return true;
        const relative = path.relative(root, candidate);
        return relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
      }));
    if (!resolved) throw new Error(`File is missing or outside the connected workspace: ${filePath}`);
    return resolved;
  }

  /** Read a workspace file safely for viewing in the editor. */
  async function readWorkspaceFile(filePath: string, metadataOnly = false): Promise<{ content: string; fullPath: string }> {
    const resolved = resolveViewablePath(filePath);
    if (isProtectedSkillPath(resolved)) throw new Error('Protected skill files cannot be opened through the general file viewer.');
    const stat = await fs.promises.stat(resolved);
    if (stat.isDirectory()) {
      throw new Error(`Cannot open directory as file: ${filePath}`);
    }
    if (metadataOnly) return { content: '', fullPath: resolved };
    if (stat.size > 5 * 1024 * 1024) {
      throw new Error(`File is too large to preview (>5MB): ${filePath}`);
    }
    const content = await fs.promises.readFile(resolved, 'utf-8');
    return { content, fullPath: resolved };
  }

  return {
    hasWorkspaceFolder, setCoworkWorkspaces, setCoworkWorkspace, addCoworkFolders, removeCoworkFolder,
    setCoworkPrimaryFolder, setCodeWorkspace, setDesignWorkspace, setDiagramWorkspace, applyWorkspaceFolder,
    addConnectedFolders, selectCoworkProject, createCoworkProject, updateCoworkProject,
    deleteCoworkProjectById, importCoworkFromChat, pickProjectRoot, listFolderFiles,
    readWorkspaceFile, resolveViewablePath, openEditableFile, saveEditableFile,
  };
}
