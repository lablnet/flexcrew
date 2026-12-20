import type { IpcHandle } from './ipc/ipcTypes.js';
import * as path from 'path';
import { assertPrivacyNotRestarting } from './privacy/privacyHost.js';
import { assertPrivateIpcChannel } from './privacy/ipcPolicy.js';
import { isInsideFolder } from './pathContainment.js';
import { ipcMain } from 'electron';
import { assertApplicationSender } from './ipcSecurity.js';
import { registerDataHubHandlers } from './ipc/datahubHandlers.js';
import { registerDataHubScheduleHandlers } from './ipc/datahubScheduleHandlers.js';
import { registerFinanceHandlers } from './ipc/financeHandlers.js';
import { registerChatImportHandlers } from './ipc/chatImportHandlers.js';
import { registerSettingsHandlers } from './ipc/settingsHandlers.js';
import { registerWindowHandlers } from './ipc/windowHandlers.js';
import { registerSkillHandlers } from './ipc/skillHandlers.js';
import { registerSkillRecorderHandlers } from './ipc/skillRecorderHandlers.js';
import { skillRecorder } from './skillRecorder/skillRecorderRuntime.js';
import { registerFlexPilotHandlers } from './ipc/flexPilotHandlers.js';
import { flexPilot, flexPilotBar, sendToAppWindow, showFlexPilotBar, copyForFlexPilotBar, flexPilotWelcomeFacts, flexPilotMcpInfo, openFlexPilotPrivacyPage } from './flexPilot/flexPilotRuntime.js';
import { registerSessionIpcHandlers } from './ipc/sessionHandlers.js';
import { registerCodeReviewIpcHandlers } from './ipc/codeReviewHandlers.js';
import { registerGitHostIpcHandlers } from './ipc/gitHostHandlers.js';
import { registerParallelChatIpcHandlers } from './ipc/parallelChatHandlers.js';
import { registerWorkspaceIpcHandlers } from './ipc/workspaceHandlers.js';
import { registerTaskAndScheduleHandlers } from './ipc/taskHandlers.js';
import { registerDesktopControlHandlers } from './ipc/desktopControlHandlers.js';
import { registerVoiceAndCrewHandlers } from './ipc/voiceHandlers.js';
import { registerCrewApprovalHandlers } from './ipc/crewApprovalHandlers.js';
import { voicePresenceBus } from './voice/presenceBus.js';
import { registerBrowserHandlers } from './ipc/browserHandlers.js';
import { registerBackgroundBrowserHandlers } from './ipc/backgroundBrowserHandlers.js';
import { backgroundBrowserHost } from './browser/backgroundBrowserHost.js';
import type { BrowserWindow } from 'electron';
import { getDataHubScheduleRunner } from './datahub/scheduleRunner.js';
import {
  askFinance,
  selectFinanceWorkspace,
  getCurrentState,
  currentRemoteConnection,
  resolveApproval,
  createSession,
  listSessions,
  sessionStore,
  loadSessionMessages,
  sendUserMessage,
} from './agentHost.js';
import { handoffDesignToCode } from './designHandoff.js';
import { registerTerminalHandlers } from './terminal/terminalService.js';
import { registerTestRunHandlers } from './tests/testRunHost.js';
import { getRemoteTestRunManager, getTestRunManager } from '@flexcrew/core/services/testing/runtime.js';
import { nodeRemoteExec } from '@flexcrew/core/services/remote/remoteExec.js';
import { sshOptionsFor } from '@flexcrew/core/services/remote/askpass.js';
import { readRemoteTestCommands } from './tests/remoteTestCommands.js';
import { testFolderOf } from './tests/testFolder.js';
import { registerScreenCaptureHandlers } from './capture/screenCapture.js';
import { screenCaptureDeps } from './capture/captureHost.js';
import { sendToPrimaryWindow } from './windowRegistry.js';
import { getCodeWorkspaceFolder, setCodeWorkspaceFolder } from '@flexcrew/core/services/workspace/codeWorkspace.js';
import { pickDirectoryWithParent } from './dialogUtils.js';
import {
  listDatasets,
  listExtractionTemplates,
  exportDatasetToFile,
  exportComparisonToFile,
} from '@flexcrew/core';
import {
  pickAttachmentFiles,
  pickAttachmentDirectory,
  stageAttachmentBlobs,
  readAttachmentPreview,
} from './attachmentHandlers.js';
import { parentFromEvent } from './dialogUtils.js';
import type { DesignExportFormat } from '@flexcrew/core/types/design.js';
import type { DiagramCanvasPatch, DiagramExportFormat } from '@flexcrew/core/types/diagram.js';
import { exportDesignToFile, getDesignDocument, patchDesignDocument } from './designHandlers.js';
import {
  copyDiagramPngToClipboard,
  exportDiagramToFile,
  getDiagramDocument,
  patchDiagramDocument,
  restoreDiagramRevision,
} from './diagramHandlers.js';

export function registerIpcHandlers(getPrimaryWindow?: () => BrowserWindow | null): void {
  const handle: IpcHandle = (channel, handler) => {
    ipcMain.handle(channel, (event, ...args) => {
      assertApplicationSender(event, channel);
      assertPrivacyNotRestarting();
      assertPrivateIpcChannel(channel);
      return handler(event, ...args);
    });
  };

  // Modularized domain registries
  registerDataHubHandlers(handle, getCurrentState, undefined, () => getDataHubScheduleRunner().refresh());
  registerDataHubScheduleHandlers(handle, getCurrentState);
  registerFinanceHandlers(handle, () => !!getCurrentState()?.processing);
  registerChatImportHandlers(handle, sessionStore);
  registerSettingsHandlers(handle);
  registerWindowHandlers(handle);
  registerSkillHandlers(handle);
  registerSkillRecorderHandlers(handle, skillRecorder);
  registerFlexPilotHandlers(handle, flexPilot, {
    show: () => showFlexPilotBar({ aimAtScreen: true }),
    hide: () => flexPilotBar.hide(),
    resize: (height, pixelRatio) => flexPilotBar.resize(height, pixelRatio),
    copy: copyForFlexPilotBar,
    welcomeFacts: flexPilotWelcomeFacts,
    mcpInfo: flexPilotMcpInfo,
    openPrivacyPage: openFlexPilotPrivacyPage,
    toWindow: sendToAppWindow,
  });
  registerSessionIpcHandlers(handle);
  registerCodeReviewIpcHandlers(handle);
  registerGitHostIpcHandlers(handle);
  registerParallelChatIpcHandlers(handle);
  registerWorkspaceIpcHandlers(handle);
  registerTaskAndScheduleHandlers(handle);
  registerDesktopControlHandlers(handle, () => getCurrentState()?.sessionName || 'default');
  registerVoiceAndCrewHandlers(handle, { stopFlexPilot: () => flexPilot.stop(), showFlexPilot: () => showFlexPilotBar() });
  registerCrewApprovalHandlers(handle, {
    shownApproval: () => voicePresenceBus.shownApproval(),
    resolveApproval,
  });
  registerBrowserHandlers(handle, getPrimaryWindow);
  registerBackgroundBrowserHandlers(handle, backgroundBrowserHost);
  registerScreenCaptureHandlers(handle, screenCaptureDeps);
  registerTerminalHandlers(handle, {
    currentChat: () => {
      const state = getCurrentState();
      if (!state) return null;
      // A Code chat in its own worktree runs commands there, not in the project folder.
      const codeFolder = state.worktree?.enabled ? state.worktree.path : state.codeWorkspaceFolder;
      const folder = state.agentMode === 'cowork' ? state.coworkWorkspaceFolder : codeFolder;
      return { sessionName: state.sessionName, mode: state.agentMode, folder: folder ?? null };
    },
    send: sendToPrimaryWindow,
  });
  // The Tests pane: the user's own test runs for the open Code chat.
  registerTestRunHandlers(handle, {
    manager: getTestRunManager,
    currentChat: () => {
      const state = getCurrentState();
      if (!state) return null;
      return { sessionName: state.sessionName, folder: testFolderOf(state), isCode: state.agentMode === 'build', remote: !!state.remote, connection: currentRemoteConnection() };
    },
    remote: {
      manager: connection => getRemoteTestRunManager(connection, () => sshOptionsFor(connection)),
      commands: (connection, folder) => readRemoteTestCommands(nodeRemoteExec(connection, { ssh: () => sshOptionsFor(connection), timeoutMs: 20_000 }), folder),
    },
    send: sendToPrimaryWindow,
  });

  // Finance context actions
  handle('finance:select', (_event, id: string) => selectFinanceWorkspace(id));
  handle('finance:ask', (_event, id: string, revision: number, question: string) => askFinance(id, revision, question));

  // Attachment operations
  handle('attachments:pick-files', async (event, sessionName: string) => {
    return pickAttachmentFiles(sessionName, parentFromEvent(event));
  });

  handle('attachments:pick-directory', async (event, sessionName: string) => {
    return pickAttachmentDirectory(sessionName, parentFromEvent(event));
  });

  // Renderer input: validated inside (contents only, no file paths; previews only from the store).
  handle('attachments:stage-blobs', (_e, sessionName: unknown, blobs: unknown) => {
    return stageAttachmentBlobs(sessionName, blobs);
  });

  handle('attachments:read-preview', (_e, storedPath: unknown) => {
    return readAttachmentPreview(storedPath);
  });

  // Design canvas operations
  handle('design:get-document', () => {
    const state = getCurrentState();
    if (!state) return null;
    return getDesignDocument(state.sessionName);
  });

  handle('design:export', async (_e, format: DesignExportFormat) => {
    const state = getCurrentState();
    if (!state) return null;
    return exportDesignToFile(state.sessionName, format);
  });

  handle('design:handoff-to-code', (event) => {
    return handoffDesignToCode({
      current: () => {
        const state = getCurrentState();
        return state ? { sessionName: state.sessionName, processing: !!state.processing } : null;
      },
      loadDesign: getDesignDocument,
      loadMessages: loadSessionMessages,
      sessionTitle: async (name) => (await listSessions()).find((s) => s.name === name)?.title ?? null,
      codeWorkspaceFolder: () => getCodeWorkspaceFolder() ?? null,
      pickCodeFolder: () =>
        pickDirectoryWithParent(parentFromEvent(event), 'Choose the project folder for the generated code'),
      setCodeWorkspaceFolder,
      openCodeChat: () => createSession('build', undefined, { keepWorkspace: true }),
      // The turn runs for minutes; the renderer follows it through agent events, so do not await it.
      startTurn: (message, attachmentPaths) => {
        const staged = attachmentPaths.map((sourcePath) => ({ name: path.basename(sourcePath), sourcePath }));
        void sendUserMessage(message, staged).catch((error) => console.error('Design handoff turn failed:', error));
      },
    });
  });

  handle('design:patch-canvas', (_e, patch: import('@flexcrew/core/types/design.js').DesignCanvasPatch) => {
    const state = getCurrentState();
    if (!state) return null;
    return patchDesignDocument(state.sessionName, patch);
  });

  // Diagram Studio operations
  handle('diagram:get-document', () => {
    const state = getCurrentState();
    if (!state) return null;
    return getDiagramDocument(state.sessionName);
  });

  handle('diagram:patch-document', (_e, patch: DiagramCanvasPatch) => {
    const state = getCurrentState();
    const targetSession = patch.targetSessionName?.trim() || state?.sessionName;
    if (!targetSession) return null;
    // The chat name is a storage key: a plain name only, never a path.
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(targetSession)) throw new Error('Invalid chat name.');
    return patchDiagramDocument(targetSession, patch);
  });

  handle('diagram:restore-revision', (_e, pageId: string | undefined, revisionId: string) => {
    const state = getCurrentState();
    if (!state) return null;
    return restoreDiagramRevision(state.sessionName, pageId, revisionId);
  });

  handle('diagram:export', async (_e, format: DiagramExportFormat, options?: { pageId?: string; svgMarkup?: string; pngDataUrl?: string; background?: string; scale?: number }) => {
    const state = getCurrentState();
    if (!state) return null;
    return exportDiagramToFile(state.sessionName, format, options);
  });

  handle('diagram:copy-png', async (_e, options?: { pageId?: string; svgMarkup?: string; pngDataUrl?: string; background?: string; scale?: number }) => {
    const state = getCurrentState();
    if (!state) return false;
    return copyDiagramPngToClipboard(state.sessionName, options);
  });

  // DataHub dataset/comparison exports
  handle('datahub:list-datasets', () => listDatasets());
  handle('datahub:list-templates', () => listExtractionTemplates());

  handle('datahub:export-dataset', async (_e, datasetId: string, format: import('@flexcrew/core/types/datahub.js').ExportFormat) => {
    const state = getCurrentState();
    const exportDir = state?.projectRoot || process.cwd();
    return exportDatasetToFile(datasetId, format, exportDir);
  });

  handle('datahub:export-comparison', async (_e, options: import('@flexcrew/core/types/datahubComparison.js').ExportComparisonOptions) => {
    const state = getCurrentState();
    // A folder to write to is chosen by the host: the project folder, or a folder inside it.
    if (!options || typeof options !== 'object') throw new Error('Invalid export request.');
    const base = state?.projectRoot || process.cwd();
    const requested = typeof options.outputDir === 'string' && options.outputDir ? path.resolve(options.outputDir) : base;
    // Compared after symlinks are resolved: a link inside the project that leads elsewhere does not count as inside it.
    if (!isInsideFolder(base, requested)) throw new Error('Choose a folder inside the project folder.');
    return exportComparisonToFile({ ...options, outputDir: requested });
  });
}
