/**
 * @flexcrew/core public API entrypoint.
 * Exposes core domain services, storage repositories, database migrators, and types.
 */

// Database & Repositories
export * from './db/migrator.js';
export * from './db/orm.js';
export * from './db/sqliteLoader.js';
export * from './db/sqliteDatabase.js';

// Storage Utilities
export * from './services/workspace/jsonFileStore.js';
export * from './services/storage/index.js';
export * from './paths/flexcrewPaths.js';

// Domain Services
export * from './services/session/sessionStore.js';
export * from './services/session/sessionResolver.js';
export * from './services/session/fileCheckpointer.js';
export * from './services/datahub/datasetStore.js';
export * from './services/datahub/exportService.js';
export * from './services/datahub/exportComparisonService.js';
export * from './services/finance/store.js';
export * from './services/finance/analysis.js';
export * from './services/finance/planning.js';
export * from './services/finance/context.js';
export * from './services/design/designCanvasStore.js';
export * from './services/design/designExport.js';
export * from './services/design/designLayout.js';
export * from './services/design/designFonts.js';
export * from './services/design/designMotion.js';
export * from './services/design/designPrototype.js';
export * from './services/design/designHtml.js';
export * from './services/design/designHandoff.js';
export * from './services/diagram/index.js';
export * from './services/workspace/coworkWorkspace.js';
export * from './services/workspace/codeWorkspace.js';
export * from './services/workspace/designWorkspace.js';
export * from './services/workspace/diagramWorkspace.js';
export * from './services/cowork/coworkProjectStore.js';
export * from './services/cowork/coworkPrefsStore.js';
export * from './services/settings/store.js';
export * from './services/settings/types.js';
export * from './services/schedule/scheduleSqlite.js';
export * from './services/schedule/scheduleStore.js';
export * from './services/schedule/scheduleRunStore.js';
export * from './services/agent/editSnapshotStore.js';
export {
  loadPermissionRules,
  savePermissionRules,
  evaluatePermission,
} from './services/agent/permissionRules.js';
export * from './services/agent/taskTodoRegistry.js';
export * from './services/agent/subagentRegistry.js';
export * from './services/agent/approval.js';
export * from './services/agent/approvalChoice.js';
export * from './services/agent/delegation.js';
export * from './services/skills/SkillRegistry.js';
export * from './services/skills/agentSkills.js';
export * from './services/agent/qa.js';
export * from './services/agent/interrupt.js';
export {
  isImageAttachment,
  attachmentKindFor,
  getAttachmentsRoot as getSessionAttachmentsRoot,
  stageAttachments,
  stageAttachment,
  readAttachmentText,
  readAttachmentBase64,
  buildDirectoryListing,
} from './services/attachment/attachmentStore.js';
export * from './services/attachment/ingestAttachments.js';
export * from './services/bootstrap/agentBootstrap.js';
export * from './services/bridge/desktopBridge.js';
export * from './services/bridge/desktopControlBridge.js';
export * from './services/bridge/vmBridge.js';
export * from './services/desktopControl/appPermissionsStore.js';
export * from './services/desktopControl/appPolicy.js';
export * from './services/desktopControl/coordinates.js';
export * from './services/desktopControl/nativeActionTranslator.js';
export * from './llm/computerUseAdapter.js';
export * from './services/mcp/turnServer.js';
export * from './services/connectors/index.js';
export * from './services/doctor.js';
export * from './services/auth.js';
export * from './services/worktree/ensureWorktree.js';
export * from './services/voice/index.js';

// Agent & Tools
export * from './agent/BaseAgent.js';
export * from './agent/lifecycle/executeGraph.js';
export * from './agent/lifecycle/externalTurns.js';
export { HumanMessage, AIMessage, SystemMessage } from '@langchain/core/messages';
export * from './tools/registry.js';
export * from './services/tasks/taskManager.js';
export * from './config/loader.js';
