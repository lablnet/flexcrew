import { contextBridge, ipcRenderer } from 'electron';
import type { SessionMeta, SessionSearchHit } from '@flexcrew/core/types/session.js';
import type { Question } from '@flexcrew/core/types/qa.js';
import type { CoworkProject } from '@flexcrew/core/types/cowork.js';
import type { PermissionMode } from '@flexcrew/core/types/agent.js';
import type { SideChatEvent, SideChatRequest } from '../shared/types/sideChat.js';
import type { SendMessageResult } from '../shared/types/api.js';
import type {
  ApprovalChoice,
  ChatMessage,
  DesktopAgentState,
  MessageAttachment,
  ScheduleInput,
  SkillInfo,
  SlashCommandInfo,
  StagedAttachmentInput,
} from '../shared/types.js';

export type { ApprovalChoice };

/**
 * The host sends the custom avatar only when it changes (`VoicePresenceWire`); keep the last one so
 * renderer callbacks always receive a complete `VoicePresenceSnapshot`.
 */
let presenceAvatarDataUrl: string | undefined;

function mergePresenceAvatar(
  wire: import('../shared/types/voice.js').VoicePresenceWire
): import('../shared/types/voice.js').VoicePresenceSnapshot {
  if (wire.avatarChanged) presenceAvatarDataUrl = wire.crewCustomAvatarDataUrl;
  const { avatarChanged: _changed, ...snapshot } = wire;
  return { ...snapshot, crewCustomAvatarDataUrl: presenceAvatarDataUrl };
}

const agentApi = {
  sendSideChat: (request: SideChatRequest) => ipcRenderer.invoke('side-chat:send', request),
  stopSideChat: (id: string) => ipcRenderer.invoke('side-chat:stop', id),
  discardSideChat: (id: string) => ipcRenderer.invoke('side-chat:discard', id),
  onSideChatUpdate: (callback: (event: SideChatEvent) => void) => {
    const listener = (_event: unknown, update: SideChatEvent) => callback(update);
    ipcRenderer.on('side-chat:update', listener);
    return () => ipcRenderer.removeListener('side-chat:update', listener);
  },
  setWindowBackground: (color: string) => ipcRenderer.invoke('window:set-background', color),
  getSettings: () => ipcRenderer.invoke('settings:get'),
  getPrivateModeReadiness: (model: string): Promise<import('@flexcrew/core/services/privacy/policy.js').PrivateModeReadiness> => ipcRenderer.invoke('settings:privacy-readiness', model),
  getPrivateBlockedSites: (): Promise<string[]> => ipcRenderer.invoke('settings:privacy-blocked-sites'),
  onSettingsChanged: (callback: () => void) => {
    const listener = () => callback();
    ipcRenderer.on('settings:changed', listener);
    return () => ipcRenderer.removeListener('settings:changed', listener);
  },
  savePreferences: (
    input: import('@flexcrew/core/services/settings/preferences.js').PreferencesInput
  ) => ipcRenderer.invoke('settings:save-preferences', input),
  saveProvider: (input: import('@flexcrew/core/services/settings/types.js').ProviderInput) =>
    ipcRenderer.invoke('settings:save-provider', input),
  startFreshCredentials: () => ipcRenderer.invoke('settings:start-fresh-credentials'),
  discoverModels: (
    id: import('@flexcrew/core/services/settings/types.js').ProviderId,
    endpoint?: string,
    apiKey?: string,
    refresh?: boolean,
    workspaceId?: string
  ) => ipcRenderer.invoke('settings:models', id, endpoint, apiKey, refresh, workspaceId),
  detectLocalAgents: () => ipcRenderer.invoke('settings:local-agents'),
  connectLocalAgent: (id: string) => ipcRenderer.invoke('settings:connect-local-agent', id),
  openLocalAgentHelp: (id: string) => ipcRenderer.invoke('settings:local-agent-help', id),
  detectOllama: (endpoint?: string) => ipcRenderer.invoke('settings:ollama', endpoint),
  authorizeConnector: (
    name: string,
    revision: string
  ): Promise<import('../shared/types/settings.js').IntegrationSnapshot> =>
    ipcRenderer.invoke('settings:authorize-connector', name, revision),
  disconnectConnector: (
    name: string,
    revision: string
  ): Promise<import('../shared/types/settings.js').IntegrationSnapshot> =>
    ipcRenderer.invoke('settings:disconnect-connector', name, revision),
  getIntegrations: () => ipcRenderer.invoke('settings:integrations'),
  getConnectorCatalog: () => ipcRenderer.invoke('settings:connector-catalog'),
  testConnector: (input: import('../shared/types/settings.js').McpSettingsInput) =>
    ipcRenderer.invoke('settings:test-connector', input),
  saveMcpServer: (input: import('../shared/types/settings.js').McpSettingsInput) =>
    ipcRenderer.invoke('settings:save-mcp', input),
  removeMcpServer: (name: string, scope: 'global' | 'local', revision: string) =>
    ipcRenderer.invoke('settings:remove-mcp', name, scope, revision),
  togglePlugin: (root: string, enabled: boolean, revision: string) =>
    ipcRenderer.invoke('settings:toggle-plugin', root, enabled, revision),
  reloadIntegrations: () => ipcRenderer.invoke('settings:reload-integrations'),
  addPluginDirectory: () => ipcRenderer.invoke('settings:add-plugin-directory'),
  openOllamaDownload: () => ipcRenderer.invoke('settings:ollama-download'),
  onSetupRequired: (callback: () => void) => {
    const listener = () => callback();
    ipcRenderer.on('agent:setup-required', listener);
    return () => ipcRenderer.removeListener('agent:setup-required', listener);
  },
  pickChatImport: () => ipcRenderer.invoke('chat-import:pick'),
  confirmChatImport: (token: string) => ipcRenderer.invoke('chat-import:confirm', token),
  cancelChatImport: (token: string) => ipcRenderer.invoke('chat-import:cancel', token),
  listFinanceWorkspaces: () => ipcRenderer.invoke('finance:list'),
  loadFinanceWorkspace: (id: string) => ipcRenderer.invoke('finance:load', id),
  saveFinanceWorkspace: (input: import('@flexcrew/core/types/finance.js').FinanceWorkspaceInput) =>
    ipcRenderer.invoke('finance:save', input),
  deleteFinanceWorkspace: (id: string, revision: number) =>
    ipcRenderer.invoke('finance:delete', id, revision),
  pickFinanceImport: () => ipcRenderer.invoke('finance:pick-import'),
  selectFinanceWorkspace: (id: string) => ipcRenderer.invoke('finance:select', id),
  askFinance: (id: string, revision: number, question: string) =>
    ipcRenderer.invoke('finance:ask', id, revision, question),
  valueFinancePortfolio: (request: { holdings: import('@flexcrew/core/types/finance.js').FinanceHolding[]; currency: string; refresh?: boolean }) =>
    ipcRenderer.invoke('finance:portfolio-valuation', request),
  getFinanceMarketRisk: (request: { symbol: string; days: number }) => ipcRenderer.invoke('finance:market-risk', request),
  getFinanceFundamentals: (request: { symbol: string }) => ipcRenderer.invoke('finance:fundamentals', request),
  convertFinanceImport: (request: { data: import('@flexcrew/core/services/finance/analysis.js').MixedCashImport; currency: string }) =>
    ipcRenderer.invoke('finance:convert-import', request),
  getFinancePortfolioRisk: (request: { holdings: import('@flexcrew/core/types/finance.js').FinanceHolding[]; currency: string }) =>
    ipcRenderer.invoke('finance:portfolio-risk', request),
  getDataHubQualitySettings: (id: string) => ipcRenderer.invoke('datahub:quality-settings', id),
  saveDataHubQualitySettings: (
    name: string,
    id: string,
    rules: import('@flexcrew/core/types/datahubQuality.js').QualityRules,
    revision: string
  ) => ipcRenderer.invoke('datahub:quality-save', name, id, rules, revision),
  getDataHubTransformSettings: (id: string) => ipcRenderer.invoke('datahub:transform-settings', id),
  saveDataHubTransformSettings: (
    name: string,
    id: string,
    transforms: import('@flexcrew/core/types/datahubTransforms.js').TemplateTransforms,
    revision: string
  ) => ipcRenderer.invoke('datahub:transform-save', name, id, transforms, revision),
  compareDataHubRuns: (
    input: import('@flexcrew/core/types/datahubComparison.js').RunComparisonInput,
    requestId: string
  ) => ipcRenderer.invoke('datahub:compare-runs', input, requestId),
  cancelDataHubComparison: (id: string) => ipcRenderer.invoke('datahub:cancel-comparison', id),
  onDataHubComparisonProgress: (
    callback: (
      progress: import('@flexcrew/core/types/datahubComparison.js').ComparisonProgress & {
        requestId: string;
      }
    ) => void
  ) => {
    const listener = (
      _event: unknown,
      progress: import('@flexcrew/core/types/datahubComparison.js').ComparisonProgress & {
        requestId: string;
      }
    ) => callback(progress);
    ipcRenderer.on('datahub:comparison-progress', listener);
    return () => ipcRenderer.removeListener('datahub:comparison-progress', listener);
  },
  dataHubScheduleState: () => ipcRenderer.invoke('datahub:schedule-state'),
  dataHubScheduleFields: (id: string) => ipcRenderer.invoke('datahub:schedule-fields', id),
  saveDataHubSchedule: (
    name: string,
    input: import('@flexcrew/core/types/datahubSchedule.js').DataHubScheduleInput
  ) => ipcRenderer.invoke('datahub:schedule-save', name, input),
  deleteDataHubSchedule: (name: string, id: string) =>
    ipcRenderer.invoke('datahub:schedule-delete', name, id),
  runDataHubSchedule: (name: string, id: string) =>
    ipcRenderer.invoke('datahub:schedule-run', name, id),
  cancelDataHubSchedule: (name: string, id: string) =>
    ipcRenderer.invoke('datahub:schedule-cancel', name, id),
  openDataHubScheduleBrowser: (name: string, id: string) =>
    ipcRenderer.invoke('datahub:schedule-browser', name, id),
  readDataHubAlert: (id?: string) => ipcRenderer.invoke('datahub:alert-read', id),
  dataHubAlertChanges: (id: string) => ipcRenderer.invoke('datahub:alert-changes', id),
  onDataHubSchedulesChanged: (callback: () => void) => {
    const listener = () => callback();
    ipcRenderer.on('datahub:schedules-changed', listener);
    return () => ipcRenderer.removeListener('datahub:schedules-changed', listener);
  },

  dataHubBrowserTab: (
    name: string,
    input: import('@flexcrew/core/types/datahubBrowser.js').BrowserTabAction
  ) => ipcRenderer.invoke('datahub:browser-tab', name, input),
  dataHubBuilderAction: (
    name: string,
    input: import('@flexcrew/core/types/datahubBuilder.js').BuilderAction
  ) => ipcRenderer.invoke('datahub:builder-action', name, input),
  previewDataHubBuilder: (
    name: string,
    input: import('@flexcrew/core/types/datahubBuilder.js').BuilderTemplateRequest
  ) => ipcRenderer.invoke('datahub:builder-preview', name, input),
  saveDataHubBuilder: (
    name: string,
    input: import('@flexcrew/core/types/datahubBuilder.js').BuilderTemplateRequest
  ) => ipcRenderer.invoke('datahub:builder-save', name, input),

  getDataHubTemplateHistory: (id: string) => ipcRenderer.invoke('datahub:template-history', id),
  reviewDataHubTemplate: (name: string, reviewId: string, decision: 'approve' | 'reject') =>
    ipcRenderer.invoke('datahub:review-template', name, reviewId, decision),
  deleteDataHubTemplate: (sessionName: string, id: string) =>
    ipcRenderer.invoke('datahub:delete-template', sessionName, id),
  deleteDataHubDataset: (sessionName: string, id: string) =>
    ipcRenderer.invoke('datahub:delete-dataset', sessionName, id),
  getDataHubTemplate: (id: string) => ipcRenderer.invoke('datahub:get-template', id),
  getDataHubDataset: (id: string, runId?: string, offset = 0, limit = 100, search?: string) =>
    ipcRenderer.invoke('datahub:get-dataset', id, runId, offset, limit, search),
  dataHubBrowserBounds: (
    name: string,
    bounds: import('@flexcrew/core/types/datahubBrowser.js').BrowserBounds | null
  ) => ipcRenderer.invoke('datahub:browser-bounds', name, bounds),
  dataHubBrowserOcclude: (name: string, occluded: boolean): Promise<void> =>
    ipcRenderer.invoke('datahub:browser-occlude', name, occluded),
  dataHubBrowserState: (name: string) => ipcRenderer.invoke('datahub:browser-state', name),
  dataHubBrowserOpen: (name: string, url: string) =>
    ipcRenderer.invoke('datahub:browser-open', name, url),
  dataHubBrowserControl: (
    name: string,
    action: import('@flexcrew/core/types/datahubBrowser.js').BrowserControl
  ) => ipcRenderer.invoke('datahub:browser-control', name, action),
  dataHubBrowserDevice: (
    name: string,
    device: import('@flexcrew/core/types/datahubBrowser.js').BrowserDeviceMode,
    width?: number,
    height?: number
  ) => ipcRenderer.invoke('datahub:browser-device', name, device, width, height),
  runDataHubTemplate: (
    name: string,
    id: string
  ): Promise<import('@flexcrew/core/types/datahub.js').DataHubRunResult> =>
    ipcRenderer.invoke('datahub:run-template', name, id),
  saveDataHubRecording: (name: string, title: string): Promise<string> =>
    ipcRenderer.invoke('datahub:save-recording', name, title),
  backgroundBrowserState: (
    name: string
  ): Promise<import('@flexcrew/core/types/backgroundBrowser.js').BackgroundBrowserState> =>
    ipcRenderer.invoke('background-browser:state', name),
  onBackgroundBrowserState: (
    cb: (state: import('@flexcrew/core/types/backgroundBrowser.js').BackgroundBrowserState) => void
  ) => {
    const sub = (
      _: unknown,
      state: import('@flexcrew/core/types/backgroundBrowser.js').BackgroundBrowserState
    ) => cb(state);
    ipcRenderer.on('background-browser:state', sub);
    return () => ipcRenderer.removeListener('background-browser:state', sub);
  },
  onDataHubBrowserState: (
    cb: (state: import('@flexcrew/core/types/datahubBrowser.js').DataHubBrowserState) => void
  ) => {
    const sub = (
      _: unknown,
      state: import('@flexcrew/core/types/datahubBrowser.js').DataHubBrowserState
    ) => cb(state);
    ipcRenderer.on('datahub:browser-state', sub);
    return () => ipcRenderer.removeListener('datahub:browser-state', sub);
  },
  init: (projectRoot?: string): Promise<DesktopAgentState> =>
    ipcRenderer.invoke('agent:init', projectRoot),
  listSessions: (): Promise<SessionMeta[]> => ipcRenderer.invoke('agent:list-sessions'),
  listChatPlaces: (): Promise<import('../shared/chatPlaces.js').ChatPlaces> => ipcRenderer.invoke('chat-list:places'),
  setChatGroup: (name: string, group: string | null): Promise<import('../shared/chatPlaces.js').ChatPlaces> => ipcRenderer.invoke('chat-list:set-group', name, group),
  nestChat: (child: string, parent: string | null): Promise<import('../shared/chatPlaces.js').ChatPlaces> => ipcRenderer.invoke('chat-list:nest', child, parent),
  renameSession: (name: string, title: string | null): Promise<boolean> =>
    ipcRenderer.invoke('agent:rename-session', name, title),
  setSessionPinned: (name: string, pinned: boolean): Promise<boolean> =>
    ipcRenderer.invoke('agent:set-session-pinned', name, pinned),
  setSessionArchived: (name: string, archived: boolean): Promise<boolean> =>
    ipcRenderer.invoke('agent:set-session-archived', name, archived),
  deleteSession: (name: string): Promise<boolean> => ipcRenderer.invoke('agent:delete-session', name),
  editMessage: (messageId: string, text: string, sessionName?: string): Promise<boolean> =>
    ipcRenderer.invoke('agent:edit-message', messageId, text, sessionName),
  switchMessageVersion: (forkId: string, index: number, sessionName?: string): Promise<boolean> =>
    ipcRenderer.invoke('agent:switch-message-version', forkId, index, sessionName),
  forkChat: (sessionName: string, beforeMessageId?: string): Promise<{ ok: true; sessionName: string } | { ok: false; error: string }> =>
    ipcRenderer.invoke('chat:fork', sessionName, beforeMessageId),
  searchSessions: (query: string): Promise<SessionSearchHit[]> => ipcRenderer.invoke('agent:search-sessions', query),
  switchSession: (name: string): Promise<DesktopAgentState> =>
    ipcRenderer.invoke('agent:switch-session', name),
  newSession: (
    mode?: import('@flexcrew/core/types/agent.js').AgentMode,
    options?: { keepWorkspace?: boolean; incognito?: boolean }
  ): Promise<DesktopAgentState> => ipcRenderer.invoke('agent:new-session', mode, options),
  sendMessage: (
    text: string,
    attachmentInputs?: StagedAttachmentInput[],
    existingAttachments?: MessageAttachment[],
    sessionName?: string
  ): Promise<SendMessageResult> =>
    ipcRenderer.invoke('agent:send-message', text, attachmentInputs, existingAttachments, sessionName),
  pickAttachmentFiles: (sessionName: string): Promise<MessageAttachment[]> =>
    ipcRenderer.invoke('attachments:pick-files', sessionName),
  pickAttachmentDirectory: (sessionName: string): Promise<MessageAttachment | null> =>
    ipcRenderer.invoke('attachments:pick-directory', sessionName),
  stageAttachmentBlobs: (
    sessionName: string,
    blobs: StagedAttachmentInput[]
  ): Promise<MessageAttachment[]> =>
    ipcRenderer.invoke('attachments:stage-blobs', sessionName, blobs),
  readAttachmentPreview: (
    storedPath: string
  ): Promise<{ dataUrl?: string; text?: string; isImage: boolean }> =>
    ipcRenderer.invoke('attachments:read-preview', storedPath),
  interrupt: (sessionName?: string): Promise<DesktopAgentState | null> => ipcRenderer.invoke('agent:interrupt', sessionName),
  approve: (id: string, choice: ApprovalChoice): void => {
    void ipcRenderer.invoke('agent:approve', id, choice);
  },
  submitQA: (id: string, answers: Record<string, string>): void => {
    void ipcRenderer.invoke('agent:qa-submit', id, answers);
  },
  cancelQA: (id: string): void => {
    void ipcRenderer.invoke('agent:qa-cancel', id);
  },
  pickQAFile: (title?: string): Promise<string | null> =>
    ipcRenderer.invoke('agent:qa-pick-file', title),
  getState: (): Promise<DesktopAgentState | null> => ipcRenderer.invoke('agent:get-state'),
  getVmStatus: (): Promise<DesktopAgentState['vmStatus']> => ipcRenderer.invoke('settings:vm-status'),
  getNativeRuntime: () => ipcRenderer.invoke('settings:native-runtime'),
  installNativeRuntime: () => ipcRenderer.invoke('settings:install-native-runtime'),
  installLocalNativeRuntime: () => ipcRenderer.invoke('settings:install-local-native-runtime'),
  startNativeRuntime: () => ipcRenderer.invoke('settings:start-native-runtime'),
  stopNativeRuntime: () => ipcRenderer.invoke('settings:stop-native-runtime'),
  listCommands: (): Promise<SlashCommandInfo[]> => ipcRenderer.invoke('agent:list-commands'),
  listSkills: (): Promise<SkillInfo[]> => ipcRenderer.invoke('agent:list-skills'),
  skillDiagnosticCatalog: () => ipcRenderer.invoke('skills:catalog'),
  inspectSkill: (name: string) => ipcRenderer.invoke('skills:inspect', name),
  checkSkill: (name: string) => ipcRenderer.invoke('skills:check', name),
  setMode: (mode: import('@flexcrew/core/types/agent.js').AgentMode): Promise<DesktopAgentState> =>
    ipcRenderer.invoke('agent:set-mode', mode),
  listDatasets: (): Promise<import('@flexcrew/core/types/datahub.js').Dataset[]> =>
    ipcRenderer.invoke('datahub:list-datasets'),
  listExtractionTemplates: (): Promise<
    import('@flexcrew/core/types/datahub.js').ExtractionTemplate[]
  > => ipcRenderer.invoke('datahub:list-templates'),
  exportDataset: (
    datasetId: string,
    format: import('@flexcrew/core/types/datahub.js').ExportFormat
  ): Promise<string> => ipcRenderer.invoke('datahub:export-dataset', datasetId, format),
  exportComparison: (
    options: import('@flexcrew/core/types/datahubComparison.js').ExportComparisonOptions
  ): Promise<string> => ipcRenderer.invoke('datahub:export-comparison', options),
  getDesignDocument: (): Promise<import('@flexcrew/core/types/design.js').DesignDocument | null> =>
    ipcRenderer.invoke('design:get-document'),
  exportDesign: (format: import('@flexcrew/core/types/design.js').DesignExportFormat): Promise<string | null> =>
    ipcRenderer.invoke('design:export', format),
  handoffDesignToCode: (): Promise<import('../shared/types/workspace.js').DesignHandoffResult> =>
    ipcRenderer.invoke('design:handoff-to-code'),
  patchDesignCanvas: (
    patch: import('@flexcrew/core/types/design.js').DesignCanvasPatch
  ): Promise<import('@flexcrew/core/types/design.js').DesignDocument | null> =>
    ipcRenderer.invoke('design:patch-canvas', patch),
  getDiagramDocument: (): Promise<import('@flexcrew/core/types/diagram.js').DiagramDocument | null> =>
    ipcRenderer.invoke('diagram:get-document'),
  patchDiagramDocument: (
    patch: import('@flexcrew/core/types/diagram.js').DiagramCanvasPatch
  ): Promise<import('@flexcrew/core/types/diagram.js').DiagramDocument | null> =>
    ipcRenderer.invoke('diagram:patch-document', patch),
  restoreDiagramRevision: (
    pageId: string | undefined,
    revisionId: string
  ): Promise<import('@flexcrew/core/types/diagram.js').DiagramDocument | null> =>
    ipcRenderer.invoke('diagram:restore-revision', pageId, revisionId),
  exportDiagram: (
    format: import('@flexcrew/core/types/diagram.js').DiagramExportFormat,
    options?: { pageId?: string; svgMarkup?: string; pngDataUrl?: string; background?: string; scale?: number }
  ): Promise<string | null> => ipcRenderer.invoke('diagram:export', format, options),
  copyDiagramPng: (
    options?: { pageId?: string; svgMarkup?: string; pngDataUrl?: string; background?: string; scale?: number }
  ): Promise<boolean> => ipcRenderer.invoke('diagram:copy-png', options),
  listBackgroundTasks: (): Promise<import('@flexcrew/core/types/task.js').BackgroundTask[]> =>
    ipcRenderer.invoke('tasks:list'),
  stopBackgroundTask: (
    taskId: string
  ): Promise<import('@flexcrew/core/types/task.js').BackgroundTask[]> =>
    ipcRenderer.invoke('tasks:stop', taskId),
  clearFinishedBackgroundTasks: (): Promise<import('@flexcrew/core/types/task.js').BackgroundTask[]> => ipcRenderer.invoke('tasks:clear-finished'),
  listRemoteMachines: (): Promise<import('@flexcrew/core/services/remote/connection.js').RemoteConnection[]> => ipcRenderer.invoke('remote:list'),
  saveRemoteMachine: (input: unknown): Promise<import('@flexcrew/core/services/remote/connection.js').RemoteConnection[]> => ipcRenderer.invoke('remote:save', input),
  deleteRemoteMachine: (id: string): Promise<import('@flexcrew/core/services/remote/connection.js').RemoteConnection[]> => ipcRenderer.invoke('remote:delete', id),
  remotePasswordState: (): Promise<{ available: boolean; saved: string[] }> => ipcRenderer.invoke('remote:passwords'),
  saveRemotePassword: (id: string, password: string): Promise<{ available: boolean; saved: string[] }> => ipcRenderer.invoke('remote:set-password', id, password),
  forgetRemotePassword: (id: string): Promise<{ available: boolean; saved: string[] }> => ipcRenderer.invoke('remote:forget-password', id),
  testRemoteMachine: (id: string): Promise<{ ok: true } | { ok: false; reason: string }> => ipcRenderer.invoke('remote:test', id),
  startRemoteChat: (id: string, folder: string): Promise<DesktopAgentState | null> => ipcRenderer.invoke('remote:start-chat', id, folder),
  remoteShellLine: (id: string): Promise<string> => ipcRenderer.invoke('remote:shell-line', id),
  // Log watches (Server mode).
  listLogWatches: (): Promise<import('../shared/types/server.js').LogWatchesView> => ipcRenderer.invoke('server:watches'),
  setLogWatchEnabled: (id: string, enabled: boolean): Promise<import('../shared/types/server.js').LogWatchesView> => ipcRenderer.invoke('server:watch-enabled', id, enabled),
  removeLogWatch: (id: string): Promise<import('../shared/types/server.js').LogWatchesView> => ipcRenderer.invoke('server:watch-remove', id),
  dismissLogWatchAlert: (id: string): Promise<import('../shared/types/server.js').LogWatchesView> => ipcRenderer.invoke('server:alert-dismiss', id),
  onLogWatchesChanged: (callback: () => void) => {
    const listener = () => callback();
    ipcRenderer.on('server:watches-changed', listener);
    return () => ipcRenderer.removeListener('server:watches-changed', listener);
  },
  /** A log watch notification was clicked: show the watches. */
  onOpenLogWatches: (callback: () => void) => {
    const listener = () => callback();
    ipcRenderer.on('server:open-watches', listener);
    return () => ipcRenderer.removeListener('server:open-watches', listener);
  },
  designComparePicture: (id: string, side: 'design' | 'build'): Promise<string | null> => ipcRenderer.invoke('design-compare:image', id, side),
  backgroundTaskOutput: (taskId: string): Promise<string> => ipcRenderer.invoke('tasks:output', taskId),
  subagentDetail: (id: string): Promise<import('@flexcrew/core/types/subagent.js').SubagentDetail | null> => ipcRenderer.invoke('subagents:detail', id),
  savedRules: (sessionName: string) => ipcRenderer.invoke('project:saved-rules', sessionName),
  removeSavedRule: (sessionName: string, id: string): Promise<boolean> => ipcRenderer.invoke('project:remove-rule', sessionName, id),
  specialistBranches: (sessionName: string) => ipcRenderer.invoke('project:specialist-branches', sessionName),
  removeSpecialistBranch: (sessionName: string, id: string, confirmedLoss?: { uncommitted: string[]; unpushed: string[] }) => ipcRenderer.invoke('project:remove-specialist-branch', sessionName, id, confirmedLoss),
  listAgentMemory: (sessionName: string): Promise<import('@flexcrew/core/services/memory/agentMemory.js').ScopedMemoryNote[]> => ipcRenderer.invoke('memory:list', sessionName),
  deleteAgentMemory: (sessionName: string, scope: 'project' | 'user', name: string): Promise<boolean> => ipcRenderer.invoke('memory:delete', sessionName, scope, name),
  saveAgentMemory: (sessionName: string, scope: 'project' | 'user', note: { name: string; description: string; type: string; content: string }): Promise<{ ok: true } | { ok: false; reason: string }> => ipcRenderer.invoke('memory:save', sessionName, scope, note),
  stopSubagent: (sessionName: string, id: string): Promise<boolean> => ipcRenderer.invoke('subagents:stop', sessionName, id),
  listDevServers: (): Promise<import('@flexcrew/core/services/preview/DevServerManager.js').PreviewInfo[]> =>
    ipcRenderer.invoke('preview:list'),
  devServerLogs: (name: string): Promise<string> => ipcRenderer.invoke('preview:logs', name),
  stopDevServer: (name: string): Promise<import('@flexcrew/core/services/preview/DevServerManager.js').PreviewInfo[]> =>
    ipcRenderer.invoke('preview:stop', name),
  addConnectedFolders: (folders: string[]): Promise<DesktopAgentState> =>
    ipcRenderer.invoke('agent:add-connected-folders', folders),
  selectCoworkProject: (id: string): Promise<DesktopAgentState> =>
    ipcRenderer.invoke('agent:select-cowork-project', id),
  createCoworkProject: (
    name?: string,
    options?: {
      description?: string;
      instructions?: string;
      workDir?: string;
      source?: 'scratch' | 'import' | 'existing';
    }
  ): Promise<DesktopAgentState> => ipcRenderer.invoke('agent:create-cowork-project', name, options),
  updateCoworkProject: (project: CoworkProject): Promise<DesktopAgentState> =>
    ipcRenderer.invoke('agent:update-cowork-project', project),
  deleteCoworkProject: (id: string): Promise<DesktopAgentState> =>
    ipcRenderer.invoke('agent:delete-cowork-project', id),
  importCoworkFromChat: (sessionName?: string): Promise<DesktopAgentState> =>
    ipcRenderer.invoke('agent:import-cowork-from-chat', sessionName),
  setResearch: (sessionName: string, on: boolean): Promise<DesktopAgentState> =>
    ipcRenderer.invoke('agent:set-research', sessionName, on),
  setPermissionMode: (mode: PermissionMode, sessionName?: string): Promise<DesktopAgentState> =>
    ipcRenderer.invoke('agent:set-permission-mode', mode, sessionName),
  saveSchedule: (input: ScheduleInput): Promise<DesktopAgentState> =>
    ipcRenderer.invoke('agent:save-schedule', input),
  deleteSchedule: (id: string): Promise<DesktopAgentState> =>
    ipcRenderer.invoke('agent:delete-schedule', id),
  runSchedule: (id: string): Promise<DesktopAgentState> =>
    ipcRenderer.invoke('agent:run-schedule', id),
  getScheduleRuns: (
    scheduleId: string
  ): Promise<import('@flexcrew/core/types/schedule.js').ScheduleRun[]> =>
    ipcRenderer.invoke('agent:get-schedule-runs', scheduleId),
  viewScheduleRun: (runId: string): Promise<DesktopAgentState> =>
    ipcRenderer.invoke('agent:view-schedule-run', runId),
  clearViewingScheduleRun: (): Promise<DesktopAgentState | null> =>
    ipcRenderer.invoke('agent:clear-viewing-schedule-run'),
  pickConnectedFolders: (): Promise<DesktopAgentState | null> =>
    ipcRenderer.invoke('dialog:pick-connected-folders'),
  pickCoworkFolder: (): Promise<DesktopAgentState | null> =>
    ipcRenderer.invoke('dialog:pick-cowork-folder'),
  removeCoworkFolder: (folderPath: string): Promise<DesktopAgentState> =>
    ipcRenderer.invoke('agent:remove-cowork-folder', folderPath),
  setCoworkPrimaryFolder: (folderPath: string): Promise<DesktopAgentState> =>
    ipcRenderer.invoke('agent:set-cowork-primary-folder', folderPath),
  listFolderFiles: (
    rootDir: string,
    relativePath?: string
  ): Promise<import('../shared/types/workspace.js').WorkspaceFile[]> =>
    ipcRenderer.invoke('agent:list-folder-files', rootDir, relativePath),
  readWorkspaceFile: (
    filePath: string,
    metadataOnly?: boolean
  ): Promise<{ content: string; fullPath: string }> =>
    ipcRenderer.invoke('agent:read-workspace-file', filePath, metadataOnly),
  artifactPreview: (filePath: string): Promise<string> =>
    ipcRenderer.invoke('agent:artifact-preview', filePath),
  openPathExternal: (fullPath: string): Promise<string> =>
    ipcRenderer.invoke('agent:open-path-external', fullPath),
  showItemInFolder: (fullPath: string): Promise<boolean> =>
    ipcRenderer.invoke('agent:show-item-in-folder', fullPath),
  pickCodeFolder: (): Promise<DesktopAgentState | null> =>
    ipcRenderer.invoke('dialog:pick-code-folder'),
  pickDesignFolder: (): Promise<DesktopAgentState | null> =>
    ipcRenderer.invoke('dialog:pick-design-folder'),
  pickDiagramFolder: (): Promise<DesktopAgentState | null> =>
    ipcRenderer.invoke('dialog:pick-diagram-folder'),
  setCodeWorkspace: (folder: string): Promise<DesktopAgentState> =>
    ipcRenderer.invoke('agent:set-code-workspace', folder),
  setDesignWorkspace: (folder: string): Promise<DesktopAgentState> =>
    ipcRenderer.invoke('agent:set-design-workspace', folder),
  setDiagramWorkspace: (folder: string): Promise<DesktopAgentState> =>
    ipcRenderer.invoke('agent:set-diagram-workspace', folder),
  setCoworkWorkspace: (folder: string): Promise<DesktopAgentState> =>
    ipcRenderer.invoke('agent:set-cowork-workspace', folder),
  applyWorkspaceFolder: (
    mode: import('@flexcrew/core/types/agent.js').AgentMode,
    folder: string
  ): Promise<DesktopAgentState> => ipcRenderer.invoke('agent:apply-workspace-folder', mode, folder),
  applyWorkspaceFolders: (folders: string[]): Promise<DesktopAgentState> =>
    ipcRenderer.invoke('agent:add-connected-folders', folders),
  pickProject: (): Promise<DesktopAgentState | null> => ipcRenderer.invoke('dialog:pick-project'),

  onState: (cb: (state: DesktopAgentState) => void) => {
    const sub = (_: unknown, state: DesktopAgentState) => cb(state);
    ipcRenderer.on('agent:state', sub);
    return () => ipcRenderer.removeListener('agent:state', sub);
  },
  onTurnStart: (cb: () => void) => {
    const sub = () => cb();
    ipcRenderer.on('agent:turn-start', sub);
    return () => ipcRenderer.removeListener('agent:turn-start', sub);
  },
  onTurnEnd: (cb: () => void) => {
    const sub = () => cb();
    ipcRenderer.on('agent:turn-end', sub);
    return () => ipcRenderer.removeListener('agent:turn-end', sub);
  },
  onAppendMessage: (cb: (message: ChatMessage) => void) => {
    const sub = (_: unknown, message: ChatMessage) => cb(message);
    ipcRenderer.on('agent:append-message', sub);
    return () => ipcRenderer.removeListener('agent:append-message', sub);
  },
  onProcessing: (cb: (data: { processing: boolean; status?: string }) => void) => {
    const sub = (_: unknown, data: { processing: boolean; status?: string }) => cb(data);
    ipcRenderer.on('agent:processing', sub);
    return () => ipcRenderer.removeListener('agent:processing', sub);
  },
  onStreamToken: (cb: (data: { token: string; full: string }) => void) => {
    const sub = (_: unknown, data: { token: string; full: string }) => cb(data);
    ipcRenderer.on('agent:stream-token', sub);
    return () => ipcRenderer.removeListener('agent:stream-token', sub);
  },
  onStreamStart: (cb: () => void) => {
    const sub = () => cb();
    ipcRenderer.on('agent:stream-start', sub);
    return () => ipcRenderer.removeListener('agent:stream-start', sub);
  },
  onStreamEnd: (cb: (data: { text: string }) => void) => {
    const sub = (_: unknown, data: { text: string }) => cb(data);
    ipcRenderer.on('agent:stream-end', sub);
    return () => ipcRenderer.removeListener('agent:stream-end', sub);
  },
  onToolStart: (cb: (data: { action: string; target: string }) => void) => {
    const sub = (_: unknown, data: { action: string; target: string }) => cb(data);
    ipcRenderer.on('agent:tool-start', sub);
    return () => ipcRenderer.removeListener('agent:tool-start', sub);
  },
  // Changes pane.
  getSessionChanges: () => ipcRenderer.invoke('review:changes'),
  revertSessionFile: (change: unknown, chat?: string) => ipcRenderer.invoke('review:revert-file', change, chat),
  // Per-chat Git worktrees for Code chats.
  enableWorktree: (chat?: string) => ipcRenderer.invoke('worktree:enable', chat),
  cleanupWorktree: (sessionName: string, confirmedLoss?: unknown) => ipcRenderer.invoke('worktree:cleanup', sessionName, confirmedLoss),
  /** A suggested next message for the open chat (ghost text; never sent by itself). */
  onSessionTitleChanged: (cb: (data: { sessionName: string; title: string }) => void) => {
    const sub = (_: unknown, data: { sessionName: string; title: string }) => cb(data);
    ipcRenderer.on('agent:session-title-changed', sub);
    return () => ipcRenderer.removeListener('agent:session-title-changed', sub);
  },
  onPromptSuggestion: (cb: (data: { sessionName: string; text: string }) => void) => {
    const sub = (_: unknown, data: { sessionName: string; text: string }) => cb(data);
    ipcRenderer.on('agent:prompt-suggestion', sub);
    return () => ipcRenderer.removeListener('agent:prompt-suggestion', sub);
  },
  // Record a skill.
  skillRecorderState: () => ipcRenderer.invoke('skill-recorder:state'),
  skillRecorderStart: () => ipcRenderer.invoke('skill-recorder:start'),
  skillRecorderNarrate: (text: string) => ipcRenderer.invoke('skill-recorder:narrate', text),
  skillRecorderStop: () => ipcRenderer.invoke('skill-recorder:stop'),
  skillRecorderCancel: () => ipcRenderer.invoke('skill-recorder:cancel'),
  skillRecorderSave: (name: string, content: string) => ipcRenderer.invoke('skill-recorder:save', name, content),
  onSkillRecorderState: (cb: (view: unknown) => void) => {
    const sub = (_: unknown, view: unknown) => cb(view);
    ipcRenderer.on('skill-recorder:state', sub);
    return () => ipcRenderer.removeListener('skill-recorder:state', sub);
  },
  onSkillRecorderResult: (cb: (result: unknown) => void) => {
    const sub = (_: unknown, result: unknown) => cb(result);
    ipcRenderer.on('skill-recorder:result', sub);
    return () => ipcRenderer.removeListener('skill-recorder:result', sub);
  },
  // Flex Pilot.
  flexPilotShowBar: () => ipcRenderer.invoke('flex-pilot:show-bar'),
  flexPilotNotes: () => ipcRenderer.invoke('flex-pilot:notes'),
  flexPilotSetInstructions: (text: string) => ipcRenderer.invoke('flex-pilot:notes-instructions', text),
  flexPilotAddAppNote: (app: string, text: string) => ipcRenderer.invoke('flex-pilot:notes-add', app, text),
  flexPilotRemoveAppNote: (app: string, index: number) => ipcRenderer.invoke('flex-pilot:notes-remove', app, index),
  flexPilotResetNotes: () => ipcRenderer.invoke('flex-pilot:notes-reset'),
  flexPilotMemory: () => ipcRenderer.invoke('flex-pilot:memory'),
  flexPilotForgetMemory: (kind: string, index: number) => ipcRenderer.invoke('flex-pilot:memory-forget', kind, index),
  flexPilotClearMemory: () => ipcRenderer.invoke('flex-pilot:memory-clear'),
  flexPilotMcpInfo: () => ipcRenderer.invoke('flex-pilot:mcp-info'),
  flexPilotFlaggedSteps: () => ipcRenderer.invoke('flex-pilot:flagged'),
  flexPilotClearFlaggedSteps: () => ipcRenderer.invoke('flex-pilot:flagged-clear'),
  onFlexPilotWindowRequest: (cb: (request: import('../shared/types/flexPilotBar.js').FlexPilotWindowRequest) => void) => {
    const sub = (_: unknown, request: import('../shared/types/flexPilotBar.js').FlexPilotWindowRequest) => cb(request);
    ipcRenderer.on('flex-pilot:to-window', sub);
    return () => ipcRenderer.removeListener('flex-pilot:to-window', sub);
  },
  flexPilotCallTask: (task: string, mode: string, app: string | null) => ipcRenderer.invoke('flex-pilot:call-task', task, mode, app),
  flexPilotCallStop: () => ipcRenderer.invoke('flex-pilot:call-stop'),
  flexPilotCallEnded: () => ipcRenderer.invoke('flex-pilot:call-ended'),
  onFlexPilotSummon: (cb: (payload: unknown) => void) => {
    const sub = (_: unknown, payload: unknown) => cb(payload);
    ipcRenderer.on('flex-pilot:summon', sub);
    return () => ipcRenderer.removeListener('flex-pilot:summon', sub);
  },
  onFlexPilotEvent: (cb: (event: unknown) => void) => {
    const sub = (_: unknown, event: unknown) => cb(event);
    ipcRenderer.on('flex-pilot:event', sub);
    return () => ipcRenderer.removeListener('flex-pilot:event', sub);
  },
  // Chats working in the background.
  getSessionActivity: () => ipcRenderer.invoke('agent:session-activity'),
  stopSession: (name: string) => ipcRenderer.invoke('agent:stop-session', name),
  onSessionActivity: (cb: (activity: import('../shared/sessionActivity.js').SessionActivity) => void) => {
    const sub = (_: unknown, activity: import('../shared/sessionActivity.js').SessionActivity) => cb(activity);
    ipcRenderer.on('agent:session-activity', sub);
    return () => ipcRenderer.removeListener('agent:session-activity', sub);
  },
  // Triggered runs.
  scheduleAutomation: (taskId: string) => ipcRenderer.invoke('schedule:automation', taskId),
  pollScheduleTriggers: () => ipcRenderer.invoke('schedule:poll-triggers'),
  // Timeline.
  timelineView: () => ipcRenderer.invoke('timeline:view'),
  chatViewList: () => ipcRenderer.invoke('chat-view:list'),
  chatViewRead: (name: string) => ipcRenderer.invoke('chat-view:read', name),
  besideOpen: (name: string) => ipcRenderer.invoke('beside:open', name),
  besideClose: () => ipcRenderer.invoke('beside:close'),
  openChatWindow: (name: string) => ipcRenderer.invoke('chat-window:open', name),
  onOpenChatInMain: (cb: (event: { sessionName: string }) => void) => {
    const sub = (_: unknown, event: { sessionName: string }) => cb(event);
    ipcRenderer.on('chat-window:open-in-main', sub);
    return () => ipcRenderer.removeListener('chat-window:open-in-main', sub);
  },
  besideState: (name: string) => ipcRenderer.invoke('beside:state', name),
  besideSend: (name: string, text: string, attachments?: MessageAttachment[]) => ipcRenderer.invoke('beside:send', name, text, attachments),
  besideSteer: (name: string, id: string, text: string, attachments?: MessageAttachment[]): Promise<boolean> => ipcRenderer.invoke('beside:steer', name, id, text, attachments),
  besideWithdrawSteer: (name: string, id: string): Promise<boolean> => ipcRenderer.invoke('beside:withdraw-steer', name, id),
  besideInterrupt: (name: string) => ipcRenderer.invoke('beside:interrupt', name),
  besideApprove: (name: string, id: string, choice: 'once' | 'always' | 'deny') => ipcRenderer.invoke('beside:approve', name, id, choice),
  onBesideEvent: (cb: (event: { sessionName: string; channel: string; payload: unknown }) => void) => {
    const sub = (_: unknown, event: { sessionName: string; channel: string; payload: unknown }) => cb(event);
    ipcRenderer.on('beside:event', sub);
    return () => ipcRenderer.removeListener('beside:event', sub);
  },
  onBesideTaken: (cb: (event: { sessionName: string }) => void) => {
    const sub = (_: unknown, event: { sessionName: string }) => cb(event);
    ipcRenderer.on('beside:taken', sub);
    return () => ipcRenderer.removeListener('beside:taken', sub);
  },
  timelineChanges: (turn: number) => ipcRenderer.invoke('timeline:changes', turn),
  restoreFilesToTurn: (turn: number, chat?: string) => ipcRenderer.invoke('timeline:restore', turn, chat),
  forkFromTurn: (turn: number, chat?: string) => ipcRenderer.invoke('timeline:fork', turn, chat),
  // Model race.
  raceOptions: () => ipcRenderer.invoke('race:options'),
  startRace: (input: { models: string[]; prompt: string }) => ipcRenderer.invoke('race:start', input),
  listRaces: () => ipcRenderer.invoke('race:list'),
  raceReport: (id: string) => ipcRenderer.invoke('race:report', id),
  runRaceTests: (id: string) => ipcRenderer.invoke('race:run-tests', id),
  keepRaceCandidate: (id: string, sessionName: string) => ipcRenderer.invoke('race:keep', id, sessionName),
  // Start from an issue.
  issuesAvailability: () => ipcRenderer.invoke('issues:availability'),
  listIssues: () => ipcRenderer.invoke('issues:list'),
  startFromIssue: (number: number) => ipcRenderer.invoke('issues:start', number),
  // Pull request of the open Code chat.
  pullRequestStatus: (chat?: string) => ipcRenderer.invoke('pr:status', chat),
  suggestPullRequest: () => ipcRenderer.invoke('pr:suggest'),
  draftPullRequest: () => ipcRenderer.invoke('pr:draft'),
  createPullRequest: (input: { title: string; body: string; draft: boolean }, chat?: string) => ipcRenderer.invoke('pr:create', input, chat),
  savePullRequestToken: (kind: string, host: string, token: string) => ipcRenderer.invoke('pr:token-save', kind, host, token),
  forgetPullRequestToken: (kind: string, host: string) => ipcRenderer.invoke('pr:token-forget', kind, host),
  setPullRequestHostKind: (host: string, kind: string) => ipcRenderer.invoke('pr:set-host-kind', host, kind),
  mergePullRequestWhenReady: (chat?: string) => ipcRenderer.invoke('pr:merge-when-ready', chat),
  setPullRequestAutoFix: (on: boolean, chat?: string) => ipcRenderer.invoke('pr:set-auto-fix', on, chat),
  chatPullRequestsAll: () => ipcRenderer.invoke('chat-pull-requests:all'),
  linkChatPullRequest: (sessionName: string, text: string) => ipcRenderer.invoke('chat-pull-requests:link', sessionName, text),
  unlinkChatPullRequest: (sessionName: string, url: string) => ipcRenderer.invoke('chat-pull-requests:unlink', sessionName, url),
  openChatPullRequest: (sessionName: string, url: string) => ipcRenderer.invoke('chat-pull-requests:open', sessionName, url),
  refreshChatPullRequests: (sessionName: string) => ipcRenderer.invoke('chat-pull-requests:refresh', sessionName),
  onChatPullRequestsChanged: (cb: (event: { sessionName: string; pullRequests: unknown[] }) => void) => {
    const sub = (_: unknown, event: { sessionName: string; pullRequests: unknown[] }) => cb(event);
    ipcRenderer.on('chat-list:pull-requests', sub);
    return () => ipcRenderer.removeListener('chat-list:pull-requests', sub);
  },
  steerMessage: (sessionName: string, id: string, text: string, attachments?: MessageAttachment[]): Promise<boolean> => ipcRenderer.invoke('agent:steer', sessionName, id, text, attachments),
  withdrawSteer: (sessionName: string, id: string): Promise<boolean> => ipcRenderer.invoke('agent:withdraw-steer', sessionName, id),
  onSteered: (cb: (event: { sessionName: string; ids: string[] }) => void) => {
    const sub = (_: unknown, event: { sessionName: string; ids: string[] }) => cb(event);
    ipcRenderer.on('agent:steered', sub);
    return () => ipcRenderer.removeListener('agent:steered', sub);
  },
  onAutoMessage: (cb: (event: { sessionName: string; text: string }) => void) => {
    const sub = (_: unknown, event: { sessionName: string; text: string }) => cb(event);
    ipcRenderer.on('agent:auto-message', sub);
    return () => ipcRenderer.removeListener('agent:auto-message', sub);
  },
  onPullRequestEvent: (cb: (event: { kind: 'fix' | 'stopped'; sessionName: string; text: string }) => void) => {
    const sub = (_: unknown, event: { kind: 'fix' | 'stopped'; sessionName: string; text: string }) => cb(event);
    ipcRenderer.on('pr:event', sub);
    return () => ipcRenderer.removeListener('pr:event', sub);
  },
  // Messages other chats left for the open chat.
  dismissSessionNote: (noteId: string) => ipcRenderer.invoke('session-notes:dismiss', noteId),
  startNestedSession: (sessionName: string, task: { title: string; prompt: string; worktree: boolean }) => ipcRenderer.invoke('nested-session:start', sessionName, task),
  setSessionNotesBlocked: (blocked: boolean) => ipcRenderer.invoke('session-notes:set-blocked', blocked),
  // A chat held at a spending limit: continue once, or raise the limit that was reached.
  approvalSuggestion: (id: string): Promise<{ label: string } | null> => ipcRenderer.invoke('agent:approval-suggestion', id),
  approveReadOnlyAlways: (id: string): Promise<boolean> => ipcRenderer.invoke('agent:approve-read-only', id),
  cancelWakeUp: (sessionName: string): Promise<boolean> => ipcRenderer.invoke('agent:cancel-wake-up', sessionName),
  resumeBudget: (sessionName?: string) => ipcRenderer.invoke('agent:budget-resume', sessionName),
  raiseBudgetLimit: (sessionName?: string) => ipcRenderer.invoke('agent:budget-raise', sessionName),
  // Screenshots into chat. The host stages the image for the open chat and returns the attachment.
  listCaptureSources: () => ipcRenderer.invoke('capture:list-sources'),
  captureSource: (id: string) => ipcRenderer.invoke('capture:source', id),
  captureRegion: () => ipcRenderer.invoke('capture:region'),
  openCapturePermissionSettings: () => ipcRenderer.invoke('capture:open-permission-settings'),
  onScreenshotCaptured: (cb: (attachments: MessageAttachment[]) => void) => {
    const sub = (_: unknown, attachments: MessageAttachment[]) => cb(attachments);
    ipcRenderer.on('capture:attached', sub);
    return () => ipcRenderer.removeListener('capture:attached', sub);
  },
  onScreenshotProblem: (cb: (result: import('../shared/types/capture.js').CaptureResult) => void) => {
    const sub = (_: unknown, result: import('../shared/types/capture.js').CaptureResult) => cb(result);
    ipcRenderer.on('capture:problem', sub);
    return () => ipcRenderer.removeListener('capture:problem', sub);
  },
  // Editable file pane: the host checks the path, the scope and the revision a save is based on.
  openEditableFile: (filePath: string) => ipcRenderer.invoke('files:open', filePath),
  codeIndex: (action: import('@flexcrew/core/services/codeIndex/types.js').CodeIndexAction, sessionName: string) => ipcRenderer.invoke('code-index:control', action, sessionName),
  codeIndexBrowse: (request: import('@flexcrew/core/services/codeIndex/types.js').SymbolSearchInput, sessionName: string) => ipcRenderer.invoke('code-index:browse', request, sessionName),
  codeIndexSearch: (request: import('@flexcrew/core/services/codeIndex/types.js').SymbolSearchInput, sessionName: string) => ipcRenderer.invoke('code-index:search', request, sessionName),
  codeIndexWatch: (sessionName: string) => ipcRenderer.invoke('code-index:watch', sessionName),
  codeIndexUnwatch: () => ipcRenderer.invoke('code-index:unwatch'),
  onCodeIndexStatus: (cb: (update: { sessionName: string; status: import('@flexcrew/core/services/codeIndex/types.js').CodeIndexStatus }) => void) => {
    const sub = (_: unknown, update: { sessionName: string; status: import('@flexcrew/core/services/codeIndex/types.js').CodeIndexStatus }) => cb(update);
    ipcRenderer.on('code-index:status', sub);
    return () => ipcRenderer.removeListener('code-index:status', sub);
  },
  saveEditableFile: (request: import('../shared/types/api.js').SaveFileRequest) => ipcRenderer.invoke('files:write', request),
  // The user's terminal for the open chat. The host decides the chat, folder and target.
  terminalRun: (command: string, tabId?: string) => ipcRenderer.invoke('terminal:run', command, tabId),
  terminalOpen: (cols?: number, rows?: number) => ipcRenderer.invoke('terminal:open', cols, rows),
  terminalResize: (tabId: string, cols: number, rows: number) => ipcRenderer.invoke('terminal:resize', tabId, cols, rows),
  terminalSnapshot: () => ipcRenderer.invoke('terminal:snapshot'),
  terminalInput: (tabId: string, data: string) => ipcRenderer.invoke('terminal:input', tabId, data),
  terminalStop: (tabId: string) => ipcRenderer.invoke('terminal:stop', tabId),
  terminalCloseTab: (tabId: string) => ipcRenderer.invoke('terminal:close-tab', tabId),
  onTerminalEvent: (cb: (event: import('@flexcrew/core/types/terminal.js').TerminalEvent) => void) => {
    const sub = (_: unknown, event: import('@flexcrew/core/types/terminal.js').TerminalEvent) => cb(event);
    ipcRenderer.on('terminal:event', sub);
    return () => ipcRenderer.removeListener('terminal:event', sub);
  },
  testCommands: () => ipcRenderer.invoke('tests:commands'),
  testRunState: () => ipcRenderer.invoke('tests:state'),
  runTests: (name?: string, failure?: number) => ipcRenderer.invoke('tests:run', name, failure),
  stopTests: () => ipcRenderer.invoke('tests:stop'),
  onTestRunEvent: (cb: (state: import('@flexcrew/core/services/testing/testRunManager.js').TestRunState) => void) => {
    const sub = (_: unknown, state: import('@flexcrew/core/services/testing/testRunManager.js').TestRunState) => cb(state);
    ipcRenderer.on('tests:event', sub);
    return () => ipcRenderer.removeListener('tests:event', sub);
  },
  /** A `flexcrew://` link the host has already validated (and, for a folder, confirmed). */
  onDeepLink: (cb: (action: import('../shared/deepLinks.js').DeepLinkAction) => void) => {
    const sub = (_: unknown, action: import('../shared/deepLinks.js').DeepLinkAction) => cb(action);
    ipcRenderer.on('deep-link:open', sub);
    return () => ipcRenderer.removeListener('deep-link:open', sub);
  },
  onBrowserOpened: (cb: (data: { sessionName?: string }) => void) => {
    const sub = (_: unknown, data: { sessionName?: string }) => cb(data);
    ipcRenderer.on('agent:browser-opened', sub);
    return () => ipcRenderer.removeListener('agent:browser-opened', sub);
  },
  onApprovalNeeded: (cb: (data: { id: string; type: string; details: string; sideChat?: boolean; sideChatId?: string }) => void) => {
    const sub = (_: unknown, data: { id: string; type: string; details: string; sideChat?: boolean; sideChatId?: string }) => cb(data);
    ipcRenderer.on('agent:approval-needed', sub);
    return () => ipcRenderer.removeListener('agent:approval-needed', sub);
  },
  onQANeeded: (cb: (data: { id: string; questions: Question[]; sideChat?: boolean; sideChatId?: string }) => void) => {
    const sub = (_: unknown, data: { id: string; questions: Question[]; sideChat?: boolean; sideChatId?: string }) => cb(data);
    ipcRenderer.on('agent:qa-needed', sub);
    return () => ipcRenderer.removeListener('agent:qa-needed', sub);
  },
  onError: (cb: (data: { message: string }) => void) => {
    const sub = (_: unknown, data: { message: string }) => cb(data);
    ipcRenderer.on('agent:error', sub);
    return () => ipcRenderer.removeListener('agent:error', sub);
  },
  onScheduleRun: (
    cb: (data: { taskId: string; runId: string; name: string; status: string }) => void
  ) => {
    const sub = (
      _: unknown,
      data: { taskId: string; runId: string; name: string; status: string }
    ) => cb(data);
    ipcRenderer.on('agent:schedule-run', sub);
    return () => ipcRenderer.removeListener('agent:schedule-run', sub);
  },
  onScheduleRunEnd: (cb: (data: { taskId: string; runId: string }) => void) => {
    const sub = (_: unknown, data: { taskId: string; runId: string }) => cb(data);
    ipcRenderer.on('agent:schedule-run-end', sub);
    return () => ipcRenderer.removeListener('agent:schedule-run-end', sub);
  },
  onCanvasUpdated: (
    cb: (data: {
      designDocument: import('@flexcrew/core/types/design.js').DesignDocument | null;
    }) => void
  ) => {
    const sub = (
      _: unknown,
      data: { designDocument: import('@flexcrew/core/types/design.js').DesignDocument | null }
    ) => cb(data);
    ipcRenderer.on('agent:canvas-updated', sub);
    return () => ipcRenderer.removeListener('agent:canvas-updated', sub);
  },
  onDiagramUpdated: (
    cb: (data: {
      diagramDocument: import('@flexcrew/core/types/diagram.js').DiagramDocument | null;
    }) => void
  ) => {
    const sub = (
      _: unknown,
      data: { diagramDocument: import('@flexcrew/core/types/diagram.js').DiagramDocument | null }
    ) => cb(data);
    ipcRenderer.on('agent:diagram-updated', sub);
    return () => ipcRenderer.removeListener('agent:diagram-updated', sub);
  },
  getDesktopControlStatus: () => ipcRenderer.invoke('desktop-control:status'),
  requestDesktopControlPermissions: (kinds: Array<'screen' | 'accessibility'>) =>
    ipcRenderer.invoke('desktop-control:request-permissions', kinds),
  allowDesktopApp: (appIdOrName: string) =>
    ipcRenderer.invoke('desktop-control:allow-app', appIdOrName),
  revokeDesktopApp: (appIdOrName: string) =>
    ipcRenderer.invoke('desktop-control:revoke-app', appIdOrName),
  blockDesktopApp: (appIdOrName: string) =>
    ipcRenderer.invoke('desktop-control:block-app', appIdOrName),
  unblockDesktopApp: (appIdOrName: string) =>
    ipcRenderer.invoke('desktop-control:unblock-app', appIdOrName),
  pauseDesktopControl: () => ipcRenderer.invoke('desktop-control:pause'),
  resumeDesktopControl: () => ipcRenderer.invoke('desktop-control:resume'),
  stopDesktopControl: () => ipcRenderer.invoke('desktop-control:stop'),

  // Voice, Interactive Call, Screen/Camera Share & Desktop Crews
  getVoicePermissions: () => ipcRenderer.invoke('voice:permissions'),
  requestVoicePermission: (kind: 'microphone' | 'camera' | 'screen') =>
    ipcRenderer.invoke('voice:request-permission', kind),
  listScreenShareSources: () => ipcRenderer.invoke('voice:screen-sources'),
  selectScreenShareSource: (sourceId: string) =>
    ipcRenderer.invoke('voice:select-screen-source', sourceId),
  getVoiceCapabilities: (
    override?: { engine: 'cascade' } | { engine: 'native-realtime'; provider: 'openai' | 'google' }
  ) => ipcRenderer.invoke('voice:capabilities', override),
  getOfflineVoiceModels: () => ipcRenderer.invoke('voice:offline-models'),
  downloadOfflineVoiceModel: (modelId: import('../shared/types/voice.js').OfflineVoiceModelId) =>
    ipcRenderer.invoke('voice:download-offline-model', modelId),
  cancelOfflineVoiceDownload: (modelId: import('../shared/types/voice.js').OfflineVoiceModelId) =>
    ipcRenderer.invoke('voice:cancel-offline-download', modelId),
  deleteOfflineVoiceModel: (modelId: import('../shared/types/voice.js').OfflineVoiceModelId) =>
    ipcRenderer.invoke('voice:delete-offline-model', modelId),
  openOfflineVoiceModelsDir: () => ipcRenderer.invoke('voice:open-offline-models-dir'),
  openOfflineVoiceModelSource: (url: string) => ipcRenderer.invoke('voice:open-model-source', url),
  onOfflineVoiceModelProgress: (
    cb: (snapshot: import('../shared/types/voice.js').OfflineModelsSnapshot) => void
  ) => {
    const sub = (_: unknown, snapshot: import('../shared/types/voice.js').OfflineModelsSnapshot) =>
      cb(snapshot);
    ipcRenderer.on('voice:offline-model-progress', sub);
    return () => ipcRenderer.removeListener('voice:offline-model-progress', sub);
  },
  transcribeAudio: (request: import('../shared/types/voice.js').TranscribeAudioInput) =>
    ipcRenderer.invoke('voice:transcribe', request),
  synthesizeSpeech: (request: import('../shared/types/voice.js').SynthesizeSpeechInput) =>
    ipcRenderer.invoke('voice:synthesize', request),
  createOpenAIRealtimeSession: (options?: {
    model?: string;
    voice?: string;
    hasScreenShare?: boolean;
    hasCamera?: boolean;
  }) => ipcRenderer.invoke('voice:openai-realtime-session', options),
  startGeminiLive: (options?: {
    model?: string;
    voice?: string;
    hasScreenShare?: boolean;
    hasCamera?: boolean;
  }) => ipcRenderer.invoke('voice:gemini-live-start', options),
  sendGeminiLiveAudio: (pcm16kBase64: string) =>
    ipcRenderer.invoke('voice:gemini-live-audio', pcm16kBase64),
  sendGeminiLiveFrame: (jpegBase64: string) =>
    ipcRenderer.invoke('voice:gemini-live-frame', jpegBase64),
  sendGeminiLiveText: (text: string) => ipcRenderer.invoke('voice:gemini-live-text', text),
  sendGeminiLiveToolResponse: (callId: string, name: string, output: string) =>
    ipcRenderer.invoke('voice:gemini-live-tool-response', callId, name, output),
  stopGeminiLive: () => ipcRenderer.invoke('voice:gemini-live-stop'),
  onGeminiLiveEvent: (cb: (event: import('../shared/types/voice.js').GeminiLiveEvent) => void) => {
    const sub = (_: unknown, event: import('../shared/types/voice.js').GeminiLiveEvent) => cb(event);
    ipcRenderer.on('voice:gemini-live-event', sub);
    return () => ipcRenderer.removeListener('voice:gemini-live-event', sub);
  },
  runVoiceAgentTask: (task: string, options?: { newSession?: boolean }) => ipcRenderer.invoke('voice:run-agent-task', task, options),
  sendVoiceCascadeTurn: (input: {
    text: string;
    attachments?: MessageAttachment[];
    hasScreenShare?: boolean;
    hasCamera?: boolean;
  }) => ipcRenderer.invoke('voice:send-cascade-turn', input),
  saveVoiceTranscript: (role: 'user' | 'assistant', text: string, modelLabel?: string) =>
    ipcRenderer.invoke('voice:save-transcript', role, text, modelLabel),
  summarizeVoiceCall: (input: import('../shared/types/api.js').VoiceCallSummaryInput) =>
    ipcRenderer.invoke('voice:summarize-call', input),
  getVoicePresence: async () => {
    const snapshot = (await ipcRenderer.invoke('voice:get-presence')) as import('../shared/types/voice.js').VoicePresenceSnapshot;
    presenceAvatarDataUrl = snapshot.crewCustomAvatarDataUrl;
    return snapshot;
  },
  updateVoicePresence: (patch: import('../shared/types/voice.js').VoicePresencePatch) =>
    ipcRenderer.invoke('voice:update-presence', patch),
  onVoicePresenceUpdate: (cb: (snapshot: import('../shared/types/voice.js').VoicePresenceSnapshot) => void) => {
    const sub = (_: unknown, wire: import('../shared/types/voice.js').VoicePresenceWire) => cb(mergePresenceAvatar(wire));
    ipcRenderer.on('voice:presence-update', sub);
    return () => ipcRenderer.removeListener('voice:presence-update', sub);
  },
  getCrewState: () => ipcRenderer.invoke('crew:get-state'),
  toggleCrewWindow: () => ipcRenderer.invoke('crew:toggle'),
  setCrewWindowVisible: (visible: boolean) => ipcRenderer.invoke('crew:set-visible', visible),
  pickCustomCrewAvatar: () => ipcRenderer.invoke('crew:pick-custom-avatar'),
  onCrewAction: (cb: (data: { action: import('../shared/types/voice.js').CrewActionType }) => void) => {
    const sub = (_: unknown, data: { action: import('../shared/types/voice.js').CrewActionType }) => cb(data);
    ipcRenderer.on('crew:action', sub);
    return () => ipcRenderer.removeListener('crew:action', sub);
  },
  // Browser Profiles, Data Import, Site Permissions & Chrome Extension Bridge
  getBrowserSnapshot: (
    profileId?: string
  ): Promise<import('@flexcrew/core/types/browserProfiles.js').BrowserStoreSnapshot> =>
    ipcRenderer.invoke('browser:get-snapshot', profileId),
  setBrowserBackendMode: (
    mode: import('@flexcrew/core/types/browserProfiles.js').BrowserBackendMode
  ): Promise<import('@flexcrew/core/types/browserProfiles.js').BrowserStoreSnapshot> =>
    ipcRenderer.invoke('browser:set-backend-mode', mode),
  setBrowserActiveProfile: (
    profileId: string,
    sessionName?: string
  ): Promise<import('@flexcrew/core/types/browserProfiles.js').BrowserStoreSnapshot> =>
    ipcRenderer.invoke('browser:set-active-profile', profileId, sessionName),
  createBrowserProfile: (
    name: string
  ): Promise<import('@flexcrew/core/types/browserProfiles.js').BrowserStoreSnapshot> =>
    ipcRenderer.invoke('browser:create-profile', name),
  deleteBrowserProfile: (
    profileId: string
  ): Promise<import('@flexcrew/core/types/browserProfiles.js').BrowserStoreSnapshot> =>
    ipcRenderer.invoke('browser:delete-profile', profileId),
  listBrowserCookieDomains: (
    profileId: string
  ): Promise<import('@flexcrew/core/types/browserProfiles.js').BrowserCookieDomainSummary[]> =>
    ipcRenderer.invoke('browser:list-cookie-domains', profileId),
  clearBrowserCookies: (profileId: string, domain?: string): Promise<number> =>
    ipcRenderer.invoke('browser:clear-cookies', profileId, domain),
  addBrowserBookmark: (
    profileId: string,
    url: string,
    title?: string,
    folder?: string
  ): Promise<import('@flexcrew/core/types/browserProfiles.js').BrowserStoreSnapshot> =>
    ipcRenderer.invoke('browser:add-bookmark', profileId, url, title, folder),
  removeBrowserBookmark: (
    profileId: string,
    idOrUrl: string
  ): Promise<import('@flexcrew/core/types/browserProfiles.js').BrowserStoreSnapshot> =>
    ipcRenderer.invoke('browser:remove-bookmark', profileId, idOrUrl),
  clearBrowserHistory: (
    profileId: string
  ): Promise<import('@flexcrew/core/types/browserProfiles.js').BrowserStoreSnapshot> =>
    ipcRenderer.invoke('browser:clear-history', profileId),
  browserAutocomplete: (
    profileId: string,
    query: string,
    limit?: number
  ): Promise<import('@flexcrew/core/types/browserProfiles.js').BrowserAutocompleteItem[]> =>
    ipcRenderer.invoke('browser:autocomplete', profileId, query, limit),
  setBrowserSitePermission: (
    pattern: string,
    policy: import('@flexcrew/core/types/browserProfiles.js').SitePermissionPolicy
  ): Promise<import('@flexcrew/core/types/browserProfiles.js').BrowserStoreSnapshot> =>
    ipcRenderer.invoke('browser:set-site-permission', pattern, policy),
  removeBrowserSitePermission: (
    pattern: string
  ): Promise<import('@flexcrew/core/types/browserProfiles.js').BrowserStoreSnapshot> =>
    ipcRenderer.invoke('browser:remove-site-permission', pattern),
  detectInstalledBrowsers: (): Promise<
    import('@flexcrew/core/types/browserProfiles.js').DetectedBrowserProfile[]
  > => ipcRenderer.invoke('browser:detect-browsers'),
  importFromDetectedBrowser: (
    request: import('@flexcrew/core/types/browserProfiles.js').BrowserImportRequest
  ): Promise<import('@flexcrew/core/types/browserProfiles.js').BrowserImportResult> =>
    ipcRenderer.invoke('browser:import-from-browser', request),
  importBrowserDataFile: (
    kind: 'bookmarks-html' | 'cookies-file',
    targetProfileId: string,
    domainFilters?: string[]
  ): Promise<import('@flexcrew/core/types/browserProfiles.js').BrowserImportResult | null> =>
    ipcRenderer.invoke('browser:import-from-file', kind, targetProfileId, domainFilters),
  getChromeBridgeStatus: (): Promise<
    import('@flexcrew/core/types/browserProfiles.js').ChromeBridgeStatus
  > => ipcRenderer.invoke('browser:chrome-bridge-status'),
  refreshChromeBridgeTabs: (): Promise<
    import('@flexcrew/core/types/browserProfiles.js').ChromeBridgeTab[]
  > => ipcRenderer.invoke('browser:chrome-bridge-refresh-tabs'),
  selectChromeBridgeTab: (tabId: number): Promise<unknown> =>
    ipcRenderer.invoke('browser:chrome-bridge-select-tab', tabId),
  installChromeNativeHost: (): Promise<{
    result: import('@flexcrew/core/types/browserProfiles.js').ChromeNativeHostInstallResult;
    status: import('@flexcrew/core/types/browserProfiles.js').ChromeBridgeStatus;
  }> => ipcRenderer.invoke('browser:chrome-bridge-install-host'),
  uninstallChromeNativeHost: (): Promise<{
    result: { removed: string[] };
    status: import('@flexcrew/core/types/browserProfiles.js').ChromeBridgeStatus;
  }> => ipcRenderer.invoke('browser:chrome-bridge-uninstall-host'),
  onChromeBridgeStatus: (
    cb: (status: import('@flexcrew/core/types/browserProfiles.js').ChromeBridgeStatus) => void
  ) => {
    const sub = (
      _: unknown,
      status: import('@flexcrew/core/types/browserProfiles.js').ChromeBridgeStatus
    ) => cb(status);
    ipcRenderer.on('browser:chrome-bridge-status', sub);
    return () => ipcRenderer.removeListener('browser:chrome-bridge-status', sub);
  },
};

if (process.contextIsolated) {
  try {
    contextBridge.exposeInMainWorld('agentApi', agentApi);
  } catch (error) {
    console.error(error);
  }
} else {
  (window as unknown as { agentApi: typeof agentApi }).agentApi = agentApi;
}
