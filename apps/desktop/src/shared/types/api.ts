import type { ApprovalChoice } from '@flexcrew/core/types/core.js';
import type { PermissionMode } from '@flexcrew/core/types/agent.js';
import type { CoworkProject } from '@flexcrew/core/types/cowork.js';
import type { Question } from '@flexcrew/core/types/qa.js';
import type { SessionMeta, SessionSearchHit } from '@flexcrew/core/types/session.js';
import type { ChatMessage, MessageAttachment, StagedAttachmentInput } from './chat.js';
import type { ScheduleRun } from '@flexcrew/core/types/schedule.js';
import type { DesktopAgentState, SkillInfo } from './agent.js';
import type { SlashCommandInfo } from './commands.js';
import type { ScheduleInput, WorkspaceFile } from './workspace.js';
import type { LogWatchesView } from './server.js';
import type { SideChatEvent, SideChatRequest } from './sideChat.js';

export type { ApprovalChoice };

type PilotNotes = import('@flexcrew/core/services/flexPilot/notes/pilotNotes.js').PilotNotes;
type PilotNotesResult = { ok: true; notes: PilotNotes } | { ok: false; reason: string };
type PilotMemory = import('@flexcrew/core/services/flexPilot/memory/pilotMemory.js').PilotMemory;
type PilotMemoryChange = import('@flexcrew/core/services/flexPilot/memory/pilotMemory.js').MemoryChange;

/** A finished voice call to summarise into the chat it belonged to (`voice:summarize-call`). */
/**
 * Result of `agent:send-message`, resolved when the turn has finished. `started` is false only
 * when the host never accepted the turn (another turn running, setup or workspace folder
 * missing, empty message), so the message queue can keep the message instead of losing it.
 * A turn that ran and then failed or was stopped still counts as started.
 */
export interface SendMessageResult {
  started: boolean;
  /** Not started because "Maximum running chats" is reached; the queue offers the message again until a slot is free. */
  waitingForSlot?: boolean;
  /** Not started because the call was made for a chat that is no longer the open one. */
  staleChat?: boolean;
  state: DesktopAgentState | null;
}

export interface VoiceCallSummaryInput {
  sessionName: string;
  entries: Array<{ role: 'user' | 'assistant' | 'tool'; text: string }>;
  /** Call length in seconds, shown next to the summary heading. */
  durationSeconds?: number;
}

/** Outcome of a call summary; `added: false` covers skipped (setting off, too short, chat changed) and failed. */
export type VoiceCallSummaryResult = import('@flexcrew/core/services/voice/callSummary.js').CallSummaryResult;

/** A save from the editable file pane; `baseRevision` is the revision the edit started from. */
export interface SaveFileRequest {
  filePath: string;
  content: string;
  baseRevision: import('@flexcrew/core/services/workspace/fileEditing.js').FileRevision;
  /** The user chose to keep their text over a newer version on disk. */
  override?: boolean;
}

export interface AgentApi {
  getVmStatus(): Promise<DesktopAgentState['vmStatus']>;
  getNativeRuntime(): Promise<import('@flexcrew/core/types/nativeRuntime.js').NativeRuntimeStatus>;
  installNativeRuntime(): Promise<import('@flexcrew/core/types/nativeRuntime.js').NativeRuntimeStatus>;
  installLocalNativeRuntime(): Promise<import('@flexcrew/core/types/nativeRuntime.js').NativeRuntimeStatus>;
  startNativeRuntime(): Promise<import('@flexcrew/core/types/nativeRuntime.js').NativeRuntimeStatus>;
  stopNativeRuntime(): Promise<import('@flexcrew/core/types/nativeRuntime.js').NativeRuntimeStatus>;
  sendSideChat(request: SideChatRequest): Promise<void>;
  stopSideChat(id: string): Promise<void>;
  discardSideChat(id: string): Promise<void>;
  onSideChatUpdate(callback: (event: SideChatEvent) => void): () => void;
  getSettings(): Promise<import('@flexcrew/core/services/settings/types.js').SettingsSnapshot>;
  getPrivateModeReadiness(model: string): Promise<import('@flexcrew/core/services/privacy/policy.js').PrivateModeReadiness>;
  getPrivateBlockedSites(): Promise<string[]>;
  onSettingsChanged(callback: () => void): () => void;
  savePreferences(
    input: import('@flexcrew/core/services/settings/preferences.js').PreferencesInput
  ): Promise<import('@flexcrew/core/services/settings/types.js').SettingsSnapshot>;
  saveProvider(
    input: import('@flexcrew/core/services/settings/types.js').ProviderInput
  ): Promise<import('@flexcrew/core/services/settings/types.js').SettingsSnapshot>;
  /** Moves an unreadable saved-keys file aside (kept as a backup) so keys can be saved again. */
  startFreshCredentials(): Promise<import('@flexcrew/core/services/settings/types.js').SettingsSnapshot>;
  discoverModels(
    id: import('@flexcrew/core/services/settings/types.js').ProviderId,
    endpoint?: string,
    apiKey?: string,
    refresh?: boolean,
    /** Anthropic only: the workspace ID typed on the card, sent with the model list request. */
    workspaceId?: string
  ): Promise<import('@flexcrew/core/services/settings/types.js').ModelDiscovery>;
  detectLocalAgents(): Promise<import('./settings.js').LocalAgentDetection>;
  connectLocalAgent(
    id: import('@flexcrew/core/services/settings/types.js').LocalAgentId
  ): Promise<import('@flexcrew/core/services/settings/types.js').SettingsSnapshot>;
  openLocalAgentHelp(
    id: import('@flexcrew/core/services/settings/types.js').LocalAgentId
  ): Promise<void>;
  detectOllama(endpoint?: string): Promise<import('./settings.js').OllamaDetection>;
  getIntegrations(): Promise<import('./settings.js').IntegrationSnapshot>;
  authorizeConnector(
    name: string,
    revision: string
  ): Promise<import('./settings.js').IntegrationSnapshot>;
  disconnectConnector(
    name: string,
    revision: string
  ): Promise<import('./settings.js').IntegrationSnapshot>;
  getConnectorCatalog(): Promise<import('@flexcrew/core/types/connectors.js').ConnectorPreset[]>;
  testConnector(
    input: import('./settings.js').McpSettingsInput
  ): Promise<import('@flexcrew/core/types/connectors.js').ConnectorTestResult>;
  saveMcpServer(
    input: import('./settings.js').McpSettingsInput
  ): Promise<import('./settings.js').IntegrationSnapshot>;
  removeMcpServer(
    name: string,
    scope: 'global' | 'local',
    revision: string
  ): Promise<import('./settings.js').IntegrationSnapshot>;
  togglePlugin(
    root: string,
    enabled: boolean,
    revision: string
  ): Promise<import('./settings.js').IntegrationSnapshot>;
  reloadIntegrations(): Promise<import('./settings.js').IntegrationSnapshot>;
  addPluginDirectory(): Promise<import('./settings.js').IntegrationSnapshot>;
  openOllamaDownload(): Promise<void>;
  onSetupRequired(callback: () => void): () => void;
  /** Pick a ChatGPT or Claude export and preview it; null when the picker was cancelled. */
  pickChatImport(): Promise<import('@flexcrew/core/types/chatImport.js').ChatImportPreview | null>;
  /** Import the previewed export (by its token) into Chat. */
  confirmChatImport(token: string): Promise<import('@flexcrew/core/types/chatImport.js').ChatImportResult>;
  cancelChatImport(token: string): Promise<void>;
  listFinanceWorkspaces(): Promise<
    import('@flexcrew/core/types/finance.js').FinanceWorkspaceSummary[]
  >;
  loadFinanceWorkspace(
    id: string
  ): Promise<import('@flexcrew/core/types/finance.js').FinanceWorkspace>;
  saveFinanceWorkspace(
    input: import('@flexcrew/core/types/finance.js').FinanceWorkspaceInput
  ): Promise<import('@flexcrew/core/types/finance.js').FinanceWorkspace>;
  deleteFinanceWorkspace(id: string, revision: number): Promise<void>;
  pickFinanceImport(): Promise<
    import('@flexcrew/core/types/finance.js').FinanceImportPreview | null
  >;
  selectFinanceWorkspace(id: string): Promise<DesktopAgentState>;
  askFinance(id: string, revision: number, question: string): Promise<DesktopAgentState | null>;
  /** Value holdings at the latest prices (market data must be on in Settings). */
  valueFinancePortfolio(request: {
    holdings: import('@flexcrew/core/types/finance.js').FinanceHolding[];
    currency: string;
    /** The user pressed Refresh: reuse only very recent answers. */
    refresh?: boolean;
  }): Promise<
    import('@flexcrew/core/services/finance/markets/requests.js').MarketOutcome<
      import('@flexcrew/core/types/financeMarkets.js').PortfolioValuation
    >
  >;
  /** What today's holdings would have done over recent months (market data must be on). */
  getFinancePortfolioRisk(request: {
    holdings: import('@flexcrew/core/types/finance.js').FinanceHolding[];
    currency: string;
  }): Promise<
    import('@flexcrew/core/services/finance/markets/requests.js').MarketOutcome<
      import('@flexcrew/core/types/financeMarkets.js').PortfolioRisk
    >
  >;
  /** Convert an import's foreign-currency rows into one workspace currency at each day's rate. */
  convertFinanceImport(request: {
    data: import('@flexcrew/core/services/finance/analysis.js').MixedCashImport;
    currency: string;
  }): Promise<
    import('@flexcrew/core/services/finance/markets/requests.js').MarketOutcome<
      import('@flexcrew/core/services/finance/analysis.js').CashImport
    >
  >;
  /** Company details and recent earnings for one symbol, as far as the plan includes them. */
  getFinanceFundamentals(request: { symbol: string }): Promise<
    import('@flexcrew/core/services/finance/markets/requests.js').MarketOutcome<
      import('@flexcrew/core/types/financeMarkets.js').CompanyFundamentals
    >
  >;
  getFinanceMarketRisk(request: { symbol: string; days: number }): Promise<
    import('@flexcrew/core/services/finance/markets/requests.js').MarketOutcome<
      import('@flexcrew/core/types/financeMarkets.js').RiskMetrics
    >
  >;
  getDataHubQualitySettings(
    id: string
  ): Promise<
    ReturnType<
      typeof import('@flexcrew/core/services/datahub/quality/settings.js').getQualitySettings
    >
  >;
  saveDataHubQualitySettings(
    name: string,
    id: string,
    rules: import('@flexcrew/core/types/datahubQuality.js').QualityRules,
    revision: string
  ): Promise<import('@flexcrew/core/types/datahub.js').ExtractionTemplate>;
  getDataHubTransformSettings(
    id: string
  ): Promise<
    ReturnType<
      typeof import('@flexcrew/core/services/datahub/transforms/settings.js').getTransformSettings
    >
  >;
  saveDataHubTransformSettings(
    name: string,
    id: string,
    transforms: import('@flexcrew/core/types/datahubTransforms.js').TemplateTransforms,
    revision: string
  ): Promise<import('@flexcrew/core/types/datahub.js').ExtractionTemplate>;
  compareDataHubRuns(
    input: import('@flexcrew/core/types/datahubComparison.js').RunComparisonInput,
    requestId: string
  ): Promise<import('@flexcrew/core/types/datahubComparison.js').RunComparisonResult>;
  cancelDataHubComparison(id: string): Promise<void>;
  onDataHubComparisonProgress(
    callback: (
      progress: import('@flexcrew/core/types/datahubComparison.js').ComparisonProgress & {
        requestId: string;
      }
    ) => void
  ): () => void;
  dataHubScheduleState(): Promise<{
    schedules: import('@flexcrew/core/types/datahubSchedule.js').DataHubSchedule[];
    alerts: import('@flexcrew/core/types/datahubSchedule.js').DataHubScheduleAlert[];
    unreadCount: number;
    pendingIds: string[];
  }>;
  dataHubScheduleFields(id: string): Promise<string[]>;
  saveDataHubSchedule(
    name: string,
    input: import('@flexcrew/core/types/datahubSchedule.js').DataHubScheduleInput
  ): Promise<import('@flexcrew/core/types/datahubSchedule.js').DataHubSchedule>;
  deleteDataHubSchedule(name: string, id: string): Promise<void>;
  runDataHubSchedule(name: string, id: string): Promise<unknown>;
  cancelDataHubSchedule(name: string, id: string): Promise<void>;
  openDataHubScheduleBrowser(name: string, id: string): Promise<void>;
  readDataHubAlert(id?: string): Promise<void>;
  dataHubAlertChanges(
    id: string
  ): Promise<import('@flexcrew/core/types/datahubSchedule.js').DataHubRecordChanges>;
  onDataHubSchedulesChanged(callback: () => void): () => void;

  dataHubBrowserTab(
    name: string,
    input: import('@flexcrew/core/types/datahubBrowser.js').BrowserTabAction
  ): Promise<import('@flexcrew/core/types/datahubBrowser.js').DataHubBrowserState>;
  dataHubBuilderAction: (
    name: string,
    input: import('@flexcrew/core/types/datahubBuilder.js').BuilderAction
  ) => Promise<import('@flexcrew/core/types/datahubBrowser.js').DataHubBrowserState>;
  previewDataHubBuilder: (
    name: string,
    input: import('@flexcrew/core/types/datahubBuilder.js').BuilderTemplateRequest
  ) => Promise<import('@flexcrew/core/types/datahubBuilder.js').BuilderPreview>;
  saveDataHubBuilder: (
    name: string,
    input: import('@flexcrew/core/types/datahubBuilder.js').BuilderTemplateRequest
  ) => Promise<{
    status: string;
    verified: boolean;
    rowCount: number;
    template: import('@flexcrew/core/types/datahub.js').ExtractionTemplate;
  }>;

  getDataHubTemplateHistory: (
    id: string
  ) => Promise<import('@flexcrew/core/types/datahub.js').TemplateHistory>;
  reviewDataHubTemplate: (
    sessionName: string,
    reviewId: string,
    decision: 'approve' | 'reject'
  ) => Promise<import('@flexcrew/core/types/datahub.js').ExtractionTemplate>;
  deleteDataHubTemplate: (sessionName: string, id: string) => Promise<void>;
  deleteDataHubDataset: (sessionName: string, id: string) => Promise<void>;
  getDataHubTemplate: (
    id: string
  ) => Promise<import('@flexcrew/core/types/datahub.js').ExtractionTemplate | null>;
  getDataHubDataset: (
    id: string,
    runId?: string,
    offset?: number,
    limit?: number,
    search?: string
  ) => Promise<import('@flexcrew/core/types/datahub.js').DataHubDatasetView>;
  dataHubBrowserBounds: (
    name: string,
    bounds: import('@flexcrew/core/types/datahubBrowser.js').BrowserBounds | null
  ) => Promise<import('@flexcrew/core/types/datahubBrowser.js').DataHubBrowserState | null>;
  /** Hide/show the docked page under an app menu or drag without detaching the chat's browser. */
  dataHubBrowserOcclude: (name: string, occluded: boolean) => Promise<void>;
  dataHubBrowserState: (
    name: string
  ) => Promise<import('@flexcrew/core/types/datahubBrowser.js').DataHubBrowserState | null>;
  dataHubBrowserOpen: (
    name: string,
    url: string
  ) => Promise<import('@flexcrew/core/types/datahubBrowser.js').DataHubBrowserState>;
  dataHubBrowserControl: (
    name: string,
    action: import('@flexcrew/core/types/datahubBrowser.js').BrowserControl
  ) => Promise<import('@flexcrew/core/types/datahubBrowser.js').DataHubBrowserState>;
  dataHubBrowserDevice: (
    name: string,
    device: import('@flexcrew/core/types/datahubBrowser.js').BrowserDeviceMode,
    width?: number,
    height?: number
  ) => Promise<import('@flexcrew/core/types/datahubBrowser.js').DataHubBrowserState>;
  runDataHubTemplate: (
    name: string,
    id: string
  ) => Promise<import('@flexcrew/core/types/datahub.js').DataHubRunResult>;
  saveDataHubRecording: (name: string, title: string) => Promise<string>;
  onDataHubBrowserState: (
    cb: (state: import('@flexcrew/core/types/datahubBrowser.js').DataHubBrowserState) => void
  ) => () => void;
  /** Whether the chat's in-app browser page is being used by the agent out of view. */
  backgroundBrowserState: (
    name: string
  ) => Promise<import('@flexcrew/core/types/backgroundBrowser.js').BackgroundBrowserState>;
  onBackgroundBrowserState: (
    cb: (state: import('@flexcrew/core/types/backgroundBrowser.js').BackgroundBrowserState) => void
  ) => () => void;
  init: (projectRoot?: string) => Promise<DesktopAgentState>;
  listSessions: () => Promise<SessionMeta[]>;
  /** Which project each chat belongs to, for the chat list. */
  listChatPlaces: () => Promise<import('../chatPlaces.js').ChatPlaces>;
  /** Put a chat in a group within its project (null: no group); returns the places afterwards. */
  setChatGroup: (name: string, group: string | null) => Promise<import('../chatPlaces.js').ChatPlaces>;
  /** Nest a chat under another of the same kind (null: list it on its own); returns the places afterwards. */
  nestChat: (child: string, parent: string | null) => Promise<import('../chatPlaces.js').ChatPlaces>;
  /** Sets or clears a chat's display title (blank/null clears). Works for new chats too (an empty session is created). Resolves false only on an invalid name or storage failure. */
  renameSession: (name: string, title: string | null) => Promise<boolean>;
  /** Pins or unpins a saved chat. Resolves false if the chat does not exist. */
  setSessionPinned: (name: string, pinned: boolean) => Promise<boolean>;
  /** Archives or restores a saved chat. Resolves false if the chat does not exist. */
  setSessionArchived: (name: string, archived: boolean) => Promise<boolean>;
  /** Permanently deletes a chat and its history. Rejects while the agent is working in it. */
  deleteSession: (name: string) => Promise<boolean>;
  /**
   * Replaces a sent message with edited text and asks the agent again. The previous version stays as an
   * alternative (see ChatMessage.branch). Resolves false if a turn is running or a guard stopped it.
   */
  editMessage: (messageId: string, text: string, sessionName?: string) => Promise<boolean>;
  /** Shows another version of an edited message and the conversation that followed it. */
  switchMessageVersion: (forkId: string, index: number, sessionName?: string) => Promise<boolean>;
  /** A new chat with the open chat's conversation up to your message `beforeMessageId` (or all of it), opened. */
  forkChat: (sessionName: string, beforeMessageId?: string) => Promise<{ ok: true; sessionName: string } | { ok: false; error: string }>;
  /** Finds chats whose message text contains the query (min 2 chars), one hit per chat. */
  searchSessions: (query: string) => Promise<SessionSearchHit[]>;
  switchSession: (name: string) => Promise<DesktopAgentState>;
  /** `keepWorkspace` opens the new chat in the folder the current one uses (follow-up tasks, issues). */
  newSession: (
    mode?: import('@flexcrew/core/types/agent.js').AgentMode,
    options?: { keepWorkspace?: boolean; incognito?: boolean }
  ) => Promise<DesktopAgentState>;
  sendMessage: (
    text: string,
    attachmentInputs?: StagedAttachmentInput[],
    existingAttachments?: MessageAttachment[],
    sessionName?: string
  ) => Promise<SendMessageResult>;
  pickAttachmentFiles: (sessionName: string) => Promise<MessageAttachment[]>;
  pickAttachmentDirectory: (sessionName: string) => Promise<MessageAttachment | null>;
  stageAttachmentBlobs: (
    sessionName: string,
    blobs: StagedAttachmentInput[]
  ) => Promise<MessageAttachment[]>;
  readAttachmentPreview: (
    storedPath: string
  ) => Promise<{ dataUrl?: string; text?: string; isImage: boolean }>;
  interrupt: (sessionName?: string) => Promise<DesktopAgentState | null>;
  approve: (id: string, choice: ApprovalChoice) => void;
  submitQA: (id: string, answers: Record<string, string>) => void;
  cancelQA: (id: string) => void;
  pickQAFile: (title?: string) => Promise<string | null>;
  getState: () => Promise<DesktopAgentState | null>;
  listCommands: () => Promise<SlashCommandInfo[]>;
  listSkills: () => Promise<SkillInfo[]>;
  skillDiagnosticCatalog(): Promise<
    import('@flexcrew/core/types/skillDiagnostics.js').SkillDiagnosticCatalog
  >;
  inspectSkill(name: string): Promise<{
    scope: string;
    report: import('@flexcrew/core/types/skillDiagnostics.js').SkillDiagnosticReport;
  }>;
  checkSkill(name: string): Promise<{
    scope: string;
    report: import('@flexcrew/core/types/skillDiagnostics.js').SkillDiagnosticReport;
  }>;
  setMode: (mode: import('@flexcrew/core/types/agent.js').AgentMode) => Promise<DesktopAgentState>;
  listDatasets: () => Promise<import('@flexcrew/core/types/datahub.js').Dataset[]>;
  listExtractionTemplates: () => Promise<
    import('@flexcrew/core/types/datahub.js').ExtractionTemplate[]
  >;
  exportDataset: (
    datasetId: string,
    format: import('@flexcrew/core/types/datahub.js').ExportFormat
  ) => Promise<string>;
  exportComparison: (
    options: import('@flexcrew/core/types/datahubComparison.js').ExportComparisonOptions
  ) => Promise<string>;
  getDesignDocument: () => Promise<import('@flexcrew/core/types/design.js').DesignDocument | null>;
  exportDesign: (format: import('@flexcrew/core/types/design.js').DesignExportFormat) => Promise<string | null>;
  handoffDesignToCode: () => Promise<import('./workspace.js').DesignHandoffResult>;
  patchDesignCanvas: (
    patch: import('@flexcrew/core/types/design.js').DesignCanvasPatch
  ) => Promise<import('@flexcrew/core/types/design.js').DesignDocument | null>;
  getDiagramDocument: () => Promise<import('@flexcrew/core/types/diagram.js').DiagramDocument | null>;
  patchDiagramDocument: (
    patch: import('@flexcrew/core/types/diagram.js').DiagramCanvasPatch
  ) => Promise<import('@flexcrew/core/types/diagram.js').DiagramDocument | null>;
  restoreDiagramRevision: (
    pageId: string | undefined,
    revisionId: string
  ) => Promise<import('@flexcrew/core/types/diagram.js').DiagramDocument | null>;
  exportDiagram: (
    format: import('@flexcrew/core/types/diagram.js').DiagramExportFormat,
    options?: { pageId?: string; svgMarkup?: string; pngDataUrl?: string; background?: string; scale?: number }
  ) => Promise<string | null>;
  copyDiagramPng: (
    options?: { pageId?: string; svgMarkup?: string; pngDataUrl?: string; background?: string; scale?: number }
  ) => Promise<boolean>;
  onDiagramUpdated: (
    cb: (data: {
      diagramDocument: import('@flexcrew/core/types/diagram.js').DiagramDocument | null;
    }) => void
  ) => () => void;
  listBackgroundTasks: () => Promise<import('@flexcrew/core/types/task.js').BackgroundTask[]>;
  stopBackgroundTask: (
    taskId: string
  ) => Promise<import('@flexcrew/core/types/task.js').BackgroundTask[]>;
  /** The end of a background task's log (bounded text; empty when there is none). */
  clearFinishedBackgroundTasks: () => Promise<import('@flexcrew/core/types/task.js').BackgroundTask[]>;
  /** A picture kept by compare_to_design (`design` or `build`), as a data URL; null when it is gone. */
  listRemoteMachines: () => Promise<import('@flexcrew/core/services/remote/connection.js').RemoteConnection[]>;
  saveRemoteMachine: (input: unknown) => Promise<import('@flexcrew/core/services/remote/connection.js').RemoteConnection[]>;
  deleteRemoteMachine: (id: string) => Promise<import('@flexcrew/core/services/remote/connection.js').RemoteConnection[]>;
  remotePasswordState: () => Promise<{ available: boolean; saved: string[] }>;
  saveRemotePassword: (id: string, password: string) => Promise<{ available: boolean; saved: string[] }>;
  forgetRemotePassword: (id: string) => Promise<{ available: boolean; saved: string[] }>;
  testRemoteMachine: (id: string) => Promise<{ ok: true } | { ok: false; reason: string }>;
  /** Start a Code chat whose folder is on a saved machine (the folder is checked there first). */
  startRemoteChat: (id: string, folder: string) => Promise<DesktopAgentState | null>;
  /** The line that opens a shell on a saved machine; the terminal runs it from the user's click. */
  remoteShellLine: (id: string) => Promise<string>;
  /** Log watches on the saved machines and their alerts (no cursors). */
  listLogWatches: () => Promise<LogWatchesView>;
  setLogWatchEnabled: (id: string, enabled: boolean) => Promise<LogWatchesView>;
  removeLogWatch: (id: string) => Promise<LogWatchesView>;
  dismissLogWatchAlert: (id: string) => Promise<LogWatchesView>;
  onLogWatchesChanged: (callback: () => void) => () => void;
  /** A log watch notification was clicked. */
  onOpenLogWatches: (callback: () => void) => () => void;
  designComparePicture: (id: string, side: 'design' | 'build') => Promise<string | null>;
  backgroundTaskOutput: (taskId: string) => Promise<string>;
  /** One of the open chat's specialists with its steps, live text and report; null when it has none by that id. */
  subagentDetail: (id: string) => Promise<import('@flexcrew/core/types/subagent.js').SubagentDetail | null>;
  /** Stop a specialist of the open chat that works in the background. `sessionName` is the chat it is shown for; it is refused when another chat is open. Resolves false when there is none to stop. */
  stopSubagent: (sessionName: string, id: string) => Promise<boolean>;
  listDevServers: () => Promise<import('@flexcrew/core/services/preview/DevServerManager.js').PreviewInfo[]>;
  /** Recent output of one of the open chat's dev servers (bounded text; empty when there is none). */
  devServerLogs: (name: string) => Promise<string>;
  stopDevServer: (name: string) => Promise<import('@flexcrew/core/services/preview/DevServerManager.js').PreviewInfo[]>;
  onCanvasUpdated: (
    cb: (data: {
      designDocument: import('@flexcrew/core/types/design.js').DesignDocument | null;
    }) => void
  ) => () => void;
  addConnectedFolders: (folders: string[]) => Promise<DesktopAgentState>;
  selectCoworkProject: (id: string) => Promise<DesktopAgentState>;
  createCoworkProject: (
    name?: string,
    options?: {
      description?: string;
      instructions?: string;
      workDir?: string;
      source?: 'scratch' | 'import' | 'existing';
    }
  ) => Promise<DesktopAgentState>;
  updateCoworkProject: (project: CoworkProject) => Promise<DesktopAgentState>;
  deleteCoworkProject: (id: string) => Promise<DesktopAgentState>;
  importCoworkFromChat: (sessionName?: string) => Promise<DesktopAgentState>;
  /** Turn Research on or off for the open chat, named so a stale window cannot change another chat. */
  setResearch: (sessionName: string, on: boolean) => Promise<DesktopAgentState>;
  setPermissionMode: (mode: PermissionMode, sessionName?: string) => Promise<DesktopAgentState>;
  saveSchedule: (input: ScheduleInput) => Promise<DesktopAgentState>;
  deleteSchedule: (id: string) => Promise<DesktopAgentState>;
  runSchedule: (id: string) => Promise<DesktopAgentState>;
  getScheduleRuns: (scheduleId: string) => Promise<ScheduleRun[]>;
  viewScheduleRun: (runId: string) => Promise<DesktopAgentState>;
  clearViewingScheduleRun: () => Promise<DesktopAgentState | null>;
  pickConnectedFolders: () => Promise<DesktopAgentState | null>;
  pickCoworkFolder: () => Promise<DesktopAgentState | null>;
  removeCoworkFolder: (folderPath: string) => Promise<DesktopAgentState>;
  setCoworkPrimaryFolder: (folderPath: string) => Promise<DesktopAgentState>;
  listFolderFiles: (rootDir: string, relativePath?: string) => Promise<WorkspaceFile[]>;
  readWorkspaceFile: (
    filePath: string,
    metadataOnly?: boolean
  ) => Promise<{ content: string; fullPath: string }>;
  artifactPreview: (filePath: string) => Promise<string>;
  openPathExternal: (fullPath: string) => Promise<string>;
  showItemInFolder: (fullPath: string) => Promise<boolean>;
  pickCodeFolder: () => Promise<DesktopAgentState | null>;
  pickDesignFolder: () => Promise<DesktopAgentState | null>;
  pickDiagramFolder: () => Promise<DesktopAgentState | null>;
  setCodeWorkspace: (folder: string) => Promise<DesktopAgentState>;
  setDesignWorkspace: (folder: string) => Promise<DesktopAgentState>;
  setDiagramWorkspace: (folder: string) => Promise<DesktopAgentState>;
  setCoworkWorkspace: (folder: string) => Promise<DesktopAgentState>;
  applyWorkspaceFolder: (
    mode: import('@flexcrew/core/types/agent.js').AgentMode,
    folder: string
  ) => Promise<DesktopAgentState>;
  applyWorkspaceFolders: (folders: string[]) => Promise<DesktopAgentState>;
  pickProject: () => Promise<DesktopAgentState | null>;
  onState: (cb: (state: DesktopAgentState) => void) => () => void;
  onTurnStart: (cb: () => void) => () => void;
  onTurnEnd: (cb: () => void) => () => void;
  onAppendMessage: (cb: (message: ChatMessage) => void) => () => void;
  onProcessing: (cb: (data: { processing: boolean; status?: string }) => void) => () => void;
  onStreamToken: (cb: (data: { token: string; full: string }) => void) => () => void;
  onStreamStart: (cb: () => void) => () => void;
  onStreamEnd: (cb: (data: { text: string }) => void) => () => void;
  onToolStart: (cb: (data: { action: string; target: string }) => void) => () => void;
  /** What the open chat changed, one before/after pair per file. */
  getSessionChanges: () => Promise<import('@flexcrew/core/services/review/changes.js').SessionChanges>;
  /** Put one file back as it was. `stale` means it changed after it was shown and nothing was written. */
  revertSessionFile: (change: import('@flexcrew/core/services/review/changes.js').FileChange, chat?: string) => Promise<import('@flexcrew/core/services/review/changes.js').RevertResult>;
  /** Give the open Code chat its own Git worktree and continue there. */
  enableWorktree: (chat?: string) => Promise<DesktopAgentState>;
  /** Remove a chat's worktree. With work in it, call again with the `work` that was shown to confirm. */
  cleanupWorktree: (sessionName: string, confirmedLoss?: unknown) => Promise<import('./worktree.js').WorktreeCleanupResult>;
  /** A suggested next message for the open chat (ghost text; never sent by itself). */
  onPromptSuggestion: (cb: (data: { sessionName: string; text: string }) => void) => () => void;
  onSessionTitleChanged: (cb: (data: { sessionName: string; title: string }) => void) => () => void;
  skillRecorderState: () => Promise<import('./skillRecorder.js').SkillRecorderView>;
  skillRecorderStart: () => Promise<import('./skillRecorder.js').SkillRecorderStart>;
  skillRecorderNarrate: (text: string) => Promise<boolean>;
  skillRecorderStop: () => Promise<import('./skillRecorder.js').SkillRecorderResult>;
  skillRecorderCancel: () => Promise<void>;
  skillRecorderSave: (name: string, content: string) => Promise<import('./skillRecorder.js').SkillRecorderSave>;
  onSkillRecorderState: (cb: (view: import('./skillRecorder.js').SkillRecorderView) => void) => () => void;
  onSkillRecorderResult: (cb: (result: import('./skillRecorder.js').SkillRecorderResult) => void) => () => void;
  /** Open the Flex Pilot bar (its own window; runs are given, watched and answered there). */
  flexPilotShowBar: () => Promise<void>;
  /** Flex Pilot's instructions and app notes, for Settings; the host checks every change. */
  flexPilotNotes: () => Promise<PilotNotes>;
  flexPilotSetInstructions: (text: string) => Promise<PilotNotesResult>;
  flexPilotAddAppNote: (app: string, text: string) => Promise<PilotNotesResult>;
  flexPilotRemoveAppNote: (app: string, index: number) => Promise<PilotNotesResult>;
  flexPilotResetNotes: () => Promise<{ notes: PilotNotes; summary: string }>;
  flexPilotMemory: () => Promise<PilotMemory>;
  flexPilotForgetMemory: (kind: 'tasks' | 'preferences', index: number) => Promise<PilotMemoryChange>;
  flexPilotClearMemory: () => Promise<{ memory: PilotMemory; summary: string }>;
  flexPilotMcpInfo: () => Promise<import('./flexPilotBar.js').FlexPilotMcpInfo>;
  flexPilotFlaggedSteps: () => Promise<import('@flexcrew/core/services/flexPilot/safety/flaggedSteps.js').FlaggedStep[]>;
  flexPilotClearFlaggedSteps: () => Promise<void>;
  /** The Flex Pilot bar asks the app window to open Settings or a chat with a draft. */
  onFlexPilotWindowRequest: (cb: (request: import('./flexPilotBar.js').FlexPilotWindowRequest) => void) => () => void;
  /** A live call's `flex_pilot` / `flex_pilot_stop`: JSON for the model. */
  flexPilotCallTask: (task: string, mode: string, app: string | null) => Promise<string>;
  flexPilotCallStop: () => Promise<string>;
  /** The call ended: the run it started stops. */
  flexPilotCallEnded: () => Promise<void>;
  /** Which chats are working, finished in the background, or waiting for the user. */
  getSessionActivity: () => Promise<import('../sessionActivity.js').SessionActivity>;
  /** Stop a chat's task by name (the open chat or one working in the background). */
  stopSession: (name: string) => Promise<import('../sessionActivity.js').SessionActivity>;
  onSessionActivity: (cb: (activity: import('../sessionActivity.js').SessionActivity) => void) => () => void;
  /** Continue the open chat past the spending limit that paused it. */
  /** A schedule's triggered-run options (own worktree, draft pull request, event trigger, time limit); null for a plain schedule. */
  scheduleAutomation: (taskId: string) => Promise<import('@flexcrew/core/services/schedule/automation.js').ScheduleAutomation | null>;
  /** Look at the event triggers now; resolves with how many runs were started (after they finished). */
  pollScheduleTriggers: () => Promise<number>;
  /** The open Code chat's turns, with the files each changed. */
  timelineView: () => Promise<import('./timeline.js').TimelineView>;
  chatViewList: () => Promise<import('./chatView.js').ChatViewListItem[]>;
  chatViewRead: (name: string) => Promise<import('./chatView.js').ChatViewSnapshot | null>;
  besideOpen: (name: string) => Promise<import('./agent.js').DesktopAgentState>;
  besideClose: () => Promise<void>;
  openChatWindow: (name: string) => Promise<void>;
  onOpenChatInMain: (cb: (event: { sessionName: string }) => void) => () => void;
  besideState: (name: string) => Promise<import('./agent.js').DesktopAgentState | null>;
  besideSend: (name: string, text: string, attachments?: import('@flexcrew/core/types/attachment.js').MessageAttachment[]) => Promise<{ started: boolean; state: import('./agent.js').DesktopAgentState | null }>;
  /** Add a waiting message to the running turn of the chat shown beside the open one. */
  besideSteer: (name: string, id: string, text: string, attachments?: MessageAttachment[]) => Promise<boolean>;
  besideWithdrawSteer: (name: string, id: string) => Promise<boolean>;
  besideInterrupt: (name: string) => Promise<void>;
  besideApprove: (name: string, id: string, choice: 'once' | 'always' | 'deny') => Promise<void>;
  onBesideEvent: (cb: (event: { sessionName: string; channel: string; payload: unknown }) => void) => () => void;
  /** The chat shown beside the open one was opened in the main window or moved to its own window. */
  onBesideTaken: (cb: (event: { sessionName: string }) => void) => () => void;
  /** What one turn changed. */
  timelineChanges: (turn: number) => Promise<import('./timeline.js').TurnChangeView[]>;
  /** Fork the chat after a turn into a new chat with its own worktree; the original is untouched. */
  restoreFilesToTurn: (turn: number, chat?: string) => Promise<{ restored: number; removed: number; backup: string | null; note: string }>;
  forkFromTurn: (turn: number, chat?: string) => Promise<{ sessionName: string; state: DesktopAgentState | null }>;
  /** Models that can race and why a race cannot run in the open chat's folder. */
  raceOptions: () => Promise<import('./race.js').RaceOptions>;
  /** Start the same task in one new Code chat per model, each in its own worktree. */
  startRace: (input: { models: string[]; prompt: string }) => Promise<{ group: import('@flexcrew/core/services/race/raceGroup.js').RaceGroup; state: DesktopAgentState | null }>;
  listRaces: () => Promise<import('@flexcrew/core/services/race/raceGroup.js').RaceGroup[]>;
  raceReport: (id: string) => Promise<import('./race.js').RaceReport>;
  /** Keep one candidate; the others are archived (nothing is deleted). */
  runRaceTests: (id: string) => Promise<string[]>;
  keepRaceCandidate: (id: string, sessionName: string) => Promise<import('@flexcrew/core/services/race/raceGroup.js').RaceGroup>;
  /** Whether issues can be offered for the open Code chat's repository, and why not. */
  issuesAvailability: () => Promise<import('@flexcrew/core/services/git/issues.js').IssuesAvailability>;
  listIssues: () => Promise<import('@flexcrew/core/services/git/pullRequests.js').IssueSummary[]>;
  /** Prepare the open chat for an issue (worktree when it is fresh) and get the first message for the composer. */
  startFromIssue: (number: number) => Promise<{ prompt: string; branch: string | null; state: DesktopAgentState | null }>;
  /** Pull request of the open Code chat: what can be done, its state and checks. */
  pullRequestStatus: (chat?: string) => Promise<import('./pullRequest.js').PullRequestView>;
  /** A title and description suggested from the branch's commits. */
  suggestPullRequest: () => Promise<{ title: string; body: string }>;
  /** The assistant's draft (the plain draft from the commits when it cannot write one). */
  draftPullRequest: () => Promise<{ title: string; body: string; fromModel: boolean }>;
  /** Push the branch and open the pull request (or the host's page when FlexCrew cannot create it). */
  createPullRequest: (input: { title: string; body: string; draft: boolean }, chat?: string) => Promise<import('./pullRequest.js').CreatePullRequestOutcome>;
  savePullRequestToken: (kind: string, host: string, token: string) => Promise<import('./pullRequest.js').PullRequestView>;
  forgetPullRequestToken: (kind: string, host: string) => Promise<import('./pullRequest.js').PullRequestView>;
  setPullRequestHostKind: (host: string, kind: string) => Promise<import('./pullRequest.js').PullRequestView>;
  mergePullRequestWhenReady: (chat?: string) => Promise<import('./pullRequest.js').PullRequestView>;
  setPullRequestAutoFix: (on: boolean, chat?: string) => Promise<import('./pullRequest.js').PullRequestView>;
  /** Every chat's pull requests (several per chat), for the chat list. */
  chatPullRequestsAll: () => Promise<Record<string, import('@flexcrew/core/services/git/chatPullRequests.js').ChatPullRequest[]>>;
  /** Link a pull request of the chat's repository by its address or number. */
  linkChatPullRequest: (sessionName: string, text: string) => Promise<import('@flexcrew/core/services/git/chatPullRequests.js').ChatPullRequest[]>;
  /** Remove one from the chat (nothing changes on the host). */
  unlinkChatPullRequest: (sessionName: string, url: string) => Promise<import('@flexcrew/core/services/git/chatPullRequests.js').ChatPullRequest[]>;
  /** Open one of the chat's pull requests in the browser. */
  openChatPullRequest: (sessionName: string, url: string) => Promise<void>;
  /** Read the state of a chat's pull requests from the host now. */
  refreshChatPullRequests: (sessionName: string) => Promise<import('@flexcrew/core/services/git/chatPullRequests.js').ChatPullRequest[]>;
  /** A chat's list of pull requests changed. */
  onChatPullRequestsChanged: (cb: (event: { sessionName: string; pullRequests: import('@flexcrew/core/services/git/chatPullRequests.js').ChatPullRequest[] }) => void) => () => void;
  /** The approval rules saved for the project of this (open) chat. */
  savedRules: (sessionName: string) => Promise<import('@flexcrew/core/services/agent/savedRules.js').SavedRule[]>;
  /** Remove one of them, so the agent asks again. Resolves false when it is not there any more. */
  removeSavedRule: (sessionName: string, id: string) => Promise<boolean>;
  /** The worktrees specialists left in this chat's repository. */
  specialistBranches: (sessionName: string) => Promise<import('@flexcrew/core/services/worktree/specialistWorktree.js').SpecialistBranch[]>;
  /** Remove one. With work in it, the answer lists the work; pass that back as `confirmedLoss` to remove it. */
  removeSpecialistBranch: (sessionName: string, id: string, confirmedLoss?: { uncommitted: string[]; unpushed: string[] }) => Promise<{ status: 'removed' | 'missing' } | { status: 'needs-confirmation'; work: { uncommitted: string[]; unpushed: string[] }; lines: string[] }>;
  /** The notes the agent keeps for this (open) chat: its project's, and the ones about the user that apply everywhere. */
  listAgentMemory: (sessionName: string) => Promise<import('@flexcrew/core/services/memory/agentMemory.js').ScopedMemoryNote[]>;
  /** Delete one of those notes. Resolves false when there was none of that name in that scope. */
  deleteAgentMemory: (sessionName: string, scope: import('@flexcrew/core/services/memory/agentMemory.js').MemoryScope, name: string) => Promise<boolean>;
  /** Save the user's correction of a note. The host validates it like a note the agent writes. */
  saveAgentMemory: (sessionName: string, scope: import('@flexcrew/core/services/memory/agentMemory.js').MemoryScope, note: { name: string; description: string; type: string; content: string }) => Promise<{ ok: true } | { ok: false; reason: string }>;
  /** What "always allow" can be offered for a waiting approval: a read-only command the user has allowed several times. Null when nothing is offered. */
  approvalSuggestion: (id: string) => Promise<{ label: string } | null>;
  /** Take that offer: the command's read-only family is always allowed in this project from now on, and this command runs. */
  approveReadOnlyAlways: (id: string) => Promise<boolean>;
  /** Cancel the wake-up the agent of this (open) chat set. Resolves false when there was none. */
  cancelWakeUp: (sessionName: string) => Promise<boolean>;
  /** Add a waiting message to the running turn of the chat it was written in. Resolves false when the turn cannot take it. */
  steerMessage: (sessionName: string, id: string, text: string, attachments?: MessageAttachment[]) => Promise<boolean>;
  /** Take back a message added to the running turn that the agent has not taken yet. */
  withdrawSteer: (sessionName: string, id: string) => Promise<boolean>;
  /** The running turn took these messages: they are in the conversation now. */
  onSteered: (cb: (event: { sessionName: string; ids: string[] }) => void) => () => void;
  /** FlexCrew asks the window to send a message it wrote itself (a finish check, a design check) through the chat's queue. */
  onAutoMessage: (cb: (event: { sessionName: string; text: string }) => void) => () => void;
  onPullRequestEvent: (cb: (event: import('./pullRequest.js').PullRequestEvent) => void) => () => void;
  /** Remove a message another chat left for the open chat. */
  dismissSessionNote: (noteId: string) => Promise<DesktopAgentState | null>;
  /** Start a suggested task of the open chat (named by `sessionName`) as a nested chat under it. */
  startNestedSession: (sessionName: string, task: { title: string; prompt: string; worktree: boolean }) => Promise<import('../nestedSession.js').NestedCardStart>;
  /** Let the open chat refuse (or accept again) messages from other chats. */
  setSessionNotesBlocked: (blocked: boolean) => Promise<DesktopAgentState | null>;
  resumeBudget: (sessionName?: string) => Promise<DesktopAgentState | null>;
  /** Raise the limit that paused the open chat (saved in Settings) and continue. */
  raiseBudgetLimit: (sessionName?: string) => Promise<DesktopAgentState | null>;
  listCaptureSources: () => Promise<import('./capture.js').CaptureSourceList>;
  captureSource: (id: string) => Promise<import('./capture.js').CaptureResult>;
  /** Shows the region overlay and resolves when the user has dragged an area or cancelled. */
  captureRegion: () => Promise<import('./capture.js').CaptureResult>;
  openCapturePermissionSettings: () => Promise<void>;
  /** A screenshot taken with the global shortcut, already staged for the open chat. */
  onScreenshotCaptured: (cb: (attachments: MessageAttachment[]) => void) => () => void;
  onScreenshotProblem: (cb: (result: import('./capture.js').CaptureResult) => void) => () => void;
  openEditableFile: (filePath: string) => Promise<import('@flexcrew/core/services/workspace/fileEditing.js').OpenedFile>;
  codeIndex: (action: import('@flexcrew/core/services/codeIndex/types.js').CodeIndexAction, sessionName: string) => Promise<import('@flexcrew/core/services/codeIndex/types.js').CodeIndexStatus>;
  /** Search the open Code chat's project symbols. The host checks the request and the chat. */
  codeIndexBrowse: (request: import('@flexcrew/core/services/codeIndex/types.js').SymbolSearchInput, sessionName: string) => Promise<import('@flexcrew/core/services/codeIndex/types.js').SymbolPage>;
  codeIndexSearch: (request: import('@flexcrew/core/services/codeIndex/types.js').SymbolSearchInput, sessionName: string) => Promise<import('@flexcrew/core/services/codeIndex/types.js').SymbolHit[]>;
  /** Follow the project index: resolves to its status now, and `onCodeIndexStatus` hears every change until `codeIndexUnwatch`. */
  codeIndexWatch: (sessionName: string) => Promise<import('@flexcrew/core/services/codeIndex/types.js').CodeIndexStatus>;
  codeIndexUnwatch: () => Promise<void>;
  onCodeIndexStatus: (cb: (update: { sessionName: string; status: import('@flexcrew/core/services/codeIndex/types.js').CodeIndexStatus }) => void) => () => void;
  saveEditableFile: (request: SaveFileRequest) => Promise<import('@flexcrew/core/services/workspace/fileEditing.js').SaveResult>;
  /** Run one command line in the open chat's terminal (Code: this computer, Cowork: the VM). */
  terminalRun: (command: string, tabId?: string) => Promise<import('@flexcrew/core/types/terminal.js').TerminalTabInfo>;
  /** Open another shell tab for the open Code chat. */
  terminalOpen: (cols?: number, rows?: number) => Promise<import('@flexcrew/core/types/terminal.js').TerminalTabInfo>;
  terminalResize: (tabId: string, cols: number, rows: number) => Promise<void>;
  terminalSnapshot: () => Promise<import('@flexcrew/core/types/terminal.js').TerminalSnapshot>;
  terminalInput: (tabId: string, data: string) => Promise<void>;
  terminalStop: (tabId: string) => Promise<void>;
  terminalCloseTab: (tabId: string) => Promise<void>;
  testCommands: () => Promise<{ commands: import('@flexcrew/core/services/testing/testCommands.js').OfferedTestCommand[]; problem?: string }>;
  testRunState: () => Promise<import('@flexcrew/core/services/testing/testRunManager.js').TestRunState>;
  runTests: (name?: string, failure?: number) => Promise<import('@flexcrew/core/services/testing/testRunManager.js').TestRunState>;
  stopTests: () => Promise<import('@flexcrew/core/services/testing/testRunManager.js').TestRunState>;
  onTestRunEvent: (cb: (state: import('@flexcrew/core/services/testing/testRunManager.js').TestRunState) => void) => () => void;
  onTerminalEvent: (cb: (event: import('@flexcrew/core/types/terminal.js').TerminalEvent) => void) => () => void;
  /** A `flexcrew://` link the host has already validated (and, for a folder, confirmed). */
  onDeepLink: (cb: (action: import('../deepLinks.js').DeepLinkAction) => void) => () => void;
  onBrowserOpened: (cb: (data: { sessionName?: string }) => void) => () => void;
  /** `sideChat` (and `sideChatId`, the tab) are set when a Side Chat turn asked. */
  onApprovalNeeded: (
    cb: (data: { id: string; type: string; details: string; sideChat?: boolean; sideChatId?: string }) => void
  ) => () => void;
  onQANeeded: (cb: (data: { id: string; questions: Question[]; sideChat?: boolean; sideChatId?: string }) => void) => () => void;
  onError: (cb: (data: { message: string }) => void) => () => void;
  onScheduleRun: (
    cb: (data: { taskId: string; runId: string; name: string; status: string }) => void
  ) => () => void;
  onScheduleRunEnd: (cb: (data: { taskId: string; runId: string }) => void) => () => void;
  getDesktopControlStatus: () => Promise<{
    available: boolean;
    permissions: import('@flexcrew/core/types/desktopControl.js').DesktopPermissionStatus;
    state: import('@flexcrew/core/types/desktopControl.js').DesktopControlState;
    appPermissions: { version: 1; alwaysAllowedApps: string[]; blockedApps: string[] };
  }>;
  requestDesktopControlPermissions: (
    kinds: Array<'screen' | 'accessibility'>
  ) => Promise<import('@flexcrew/core/types/desktopControl.js').DesktopPermissionStatus>;
  allowDesktopApp: (appIdOrName: string) => Promise<{ version: 1; alwaysAllowedApps: string[]; blockedApps: string[] }>;
  revokeDesktopApp: (appIdOrName: string) => Promise<{ version: 1; alwaysAllowedApps: string[]; blockedApps: string[] }>;
  blockDesktopApp: (appIdOrName: string) => Promise<{ version: 1; alwaysAllowedApps: string[]; blockedApps: string[] }>;
  unblockDesktopApp: (appIdOrName: string) => Promise<{ version: 1; alwaysAllowedApps: string[]; blockedApps: string[] }>;
  pauseDesktopControl: () => Promise<void>;
  resumeDesktopControl: () => Promise<void>;
  stopDesktopControl: () => Promise<void>;

  // Voice, Interactive Call, Screen/Camera Share & Desktop Crews
  getVoicePermissions: () => Promise<import('./voice.js').MediaPermissionStatus>;
  requestVoicePermission: (
    kind: 'microphone' | 'camera' | 'screen'
  ) => Promise<import('./voice.js').MediaPermissionStatus>;
  listScreenShareSources: () => Promise<import('./voice.js').ScreenShareSource[]>;
  selectScreenShareSource: (sourceId: string) => Promise<boolean>;
  getVoiceCapabilities: (
    override?: { engine: 'cascade' } | { engine: 'native-realtime'; provider: 'openai' | 'google' }
  ) => Promise<import('./voice.js').VoiceCapabilitiesSummary>;
  getOfflineVoiceModels: () => Promise<import('./voice.js').OfflineModelsSnapshot>;
  downloadOfflineVoiceModel: (
    modelId: import('./voice.js').OfflineVoiceModelId
  ) => Promise<import('./voice.js').OfflineModelsSnapshot>;
  cancelOfflineVoiceDownload: (
    modelId: import('./voice.js').OfflineVoiceModelId
  ) => Promise<import('./voice.js').OfflineModelsSnapshot>;
  deleteOfflineVoiceModel: (
    modelId: import('./voice.js').OfflineVoiceModelId
  ) => Promise<import('./voice.js').OfflineModelsSnapshot>;
  openOfflineVoiceModelsDir: () => Promise<string>;
  openOfflineVoiceModelSource: (url: string) => Promise<void>;
  onOfflineVoiceModelProgress: (
    cb: (snapshot: import('./voice.js').OfflineModelsSnapshot) => void
  ) => () => void;
  transcribeAudio: (
    request: import('./voice.js').TranscribeAudioInput
  ) => Promise<import('./voice.js').TranscribeAudioOutput>;
  synthesizeSpeech: (
    request: import('./voice.js').SynthesizeSpeechInput
  ) => Promise<import('./voice.js').SynthesizeSpeechOutput>;
  createOpenAIRealtimeSession: (options?: {
    model?: string;
    voice?: string;
    hasScreenShare?: boolean;
    hasCamera?: boolean;
  }) => Promise<import('./voice.js').OpenAIRealtimeSessionInfo>;
  startGeminiLive: (options?: {
    model?: string;
    voice?: string;
    hasScreenShare?: boolean;
    hasCamera?: boolean;
  }) => Promise<{ model: string; voice: string }>;
  sendGeminiLiveAudio: (pcm16kBase64: string) => Promise<boolean>;
  sendGeminiLiveFrame: (jpegBase64: string) => Promise<boolean>;
  sendGeminiLiveText: (text: string) => Promise<boolean>;
  sendGeminiLiveToolResponse: (callId: string, name: string, output: string) => Promise<boolean>;
  stopGeminiLive: () => Promise<boolean>;
  onGeminiLiveEvent: (cb: (event: import('./voice.js').GeminiLiveEvent) => void) => () => void;
  runVoiceAgentTask: (task: string, options?: { newSession?: boolean }) => Promise<string>;
  sendVoiceCascadeTurn: (input: {
    text: string;
    attachments?: MessageAttachment[];
    hasScreenShare?: boolean;
    hasCamera?: boolean;
  }) => Promise<boolean>;
  saveVoiceTranscript: (role: 'user' | 'assistant', text: string, modelLabel?: string) => Promise<boolean>;
  /** After a call ends: add a short summary note to that chat (skipped when the setting is off or the call was tiny). */
  summarizeVoiceCall: (input: VoiceCallSummaryInput) => Promise<VoiceCallSummaryResult>;
  getVoicePresence: () => Promise<import('./voice.js').VoicePresenceSnapshot>;
  updateVoicePresence: (
    patch: import('./voice.js').VoicePresencePatch
  ) => Promise<import('./voice.js').VoicePresenceSnapshot>;
  onVoicePresenceUpdate: (cb: (snapshot: import('./voice.js').VoicePresenceSnapshot) => void) => () => void;
  getCrewState: () => Promise<{ visible: boolean; presence: import('./voice.js').VoicePresenceSnapshot }>;
  toggleCrewWindow: () => Promise<{ visible: boolean }>;
  setCrewWindowVisible: (visible: boolean) => Promise<{ visible: boolean }>;
  pickCustomCrewAvatar: () => Promise<string | null>;
  onCrewAction: (cb: (data: { action: import('./voice.js').CrewActionType }) => void) => () => void;
  // Browser Profiles, Data Import, Site Permissions & Chrome Extension Bridge
  getBrowserSnapshot: (profileId?: string) => Promise<
    import('@flexcrew/core/types/browserProfiles.js').BrowserStoreSnapshot
  >;
  setBrowserBackendMode: (
    mode: import('@flexcrew/core/types/browserProfiles.js').BrowserBackendMode
  ) => Promise<import('@flexcrew/core/types/browserProfiles.js').BrowserStoreSnapshot>;
  setBrowserActiveProfile: (
    profileId: string,
    sessionName?: string
  ) => Promise<import('@flexcrew/core/types/browserProfiles.js').BrowserStoreSnapshot>;
  createBrowserProfile: (
    name: string
  ) => Promise<import('@flexcrew/core/types/browserProfiles.js').BrowserStoreSnapshot>;
  deleteBrowserProfile: (
    profileId: string
  ) => Promise<import('@flexcrew/core/types/browserProfiles.js').BrowserStoreSnapshot>;
  listBrowserCookieDomains: (
    profileId: string
  ) => Promise<import('@flexcrew/core/types/browserProfiles.js').BrowserCookieDomainSummary[]>;
  clearBrowserCookies: (profileId: string, domain?: string) => Promise<number>;
  addBrowserBookmark: (
    profileId: string,
    url: string,
    title?: string,
    folder?: string
  ) => Promise<import('@flexcrew/core/types/browserProfiles.js').BrowserStoreSnapshot>;
  removeBrowserBookmark: (
    profileId: string,
    idOrUrl: string
  ) => Promise<import('@flexcrew/core/types/browserProfiles.js').BrowserStoreSnapshot>;
  clearBrowserHistory: (profileId: string) => Promise<
    import('@flexcrew/core/types/browserProfiles.js').BrowserStoreSnapshot
  >;
  browserAutocomplete: (
    profileId: string,
    query: string,
    limit?: number
  ) => Promise<import('@flexcrew/core/types/browserProfiles.js').BrowserAutocompleteItem[]>;
  setBrowserSitePermission: (
    pattern: string,
    policy: import('@flexcrew/core/types/browserProfiles.js').SitePermissionPolicy
  ) => Promise<import('@flexcrew/core/types/browserProfiles.js').BrowserStoreSnapshot>;
  removeBrowserSitePermission: (
    pattern: string
  ) => Promise<import('@flexcrew/core/types/browserProfiles.js').BrowserStoreSnapshot>;
  detectInstalledBrowsers: () => Promise<
    import('@flexcrew/core/types/browserProfiles.js').DetectedBrowserProfile[]
  >;
  importFromDetectedBrowser: (
    request: import('@flexcrew/core/types/browserProfiles.js').BrowserImportRequest
  ) => Promise<import('@flexcrew/core/types/browserProfiles.js').BrowserImportResult>;
  importBrowserDataFile: (
    kind: 'bookmarks-html' | 'cookies-file',
    targetProfileId: string,
    domainFilters?: string[]
  ) => Promise<import('@flexcrew/core/types/browserProfiles.js').BrowserImportResult | null>;
  getChromeBridgeStatus: () => Promise<
    import('@flexcrew/core/types/browserProfiles.js').ChromeBridgeStatus
  >;
  refreshChromeBridgeTabs: () => Promise<
    import('@flexcrew/core/types/browserProfiles.js').ChromeBridgeTab[]
  >;
  selectChromeBridgeTab: (tabId: number) => Promise<unknown>;
  installChromeNativeHost: () => Promise<{
    result: import('@flexcrew/core/types/browserProfiles.js').ChromeNativeHostInstallResult;
    status: import('@flexcrew/core/types/browserProfiles.js').ChromeBridgeStatus;
  }>;
  uninstallChromeNativeHost: () => Promise<{
    result: { removed: string[] };
    status: import('@flexcrew/core/types/browserProfiles.js').ChromeBridgeStatus;
  }>;
  onChromeBridgeStatus: (
    cb: (status: import('@flexcrew/core/types/browserProfiles.js').ChromeBridgeStatus) => void
  ) => () => void;
}

declare global {
  interface Window {
    agentApi: AgentApi;
    crewApi?: import('./voice.js').CrewWindowApi;
    /** Present only in a window that shows one chat (`preload/chatWindow.ts`). */
    chatWindowApi: import('./chatWindow.js').ChatWindowApi;
    /** Present only in the Flex Pilot bar (`preload/flexPilotBar.ts`). */
    flexPilotBarApi?: import('./flexPilotBar.js').FlexPilotBarApi;
  }
}
