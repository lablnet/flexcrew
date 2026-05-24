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
export * from './paths/flexcrewPaths.js';

// Domain Services
export * from './services/datahub/datasetStore.js';
export * from './services/datahub/exportService.js';
export * from './services/datahub/exportComparisonService.js';
export * from './services/finance/store.js';
export * from './services/finance/analysis.js';
export * from './services/finance/planning.js';
export * from './services/design/designCanvasStore.js';
export * from './services/workspace/coworkWorkspace.js';
export * from './services/workspace/codeWorkspace.js';
export * from './services/workspace/designWorkspace.js';
export * from './services/cowork/coworkProjectStore.js';
export * from './services/cowork/coworkPrefsStore.js';
export * from './services/settings/store.js';
export * from './services/settings/types.js';
export * from './services/schedule/scheduleSqlite.js';
export * from './services/agent/editSnapshotStore.js';
export {
  loadPermissionRules,
  savePermissionRules,
  evaluatePermission,
} from './services/agent/permissionRules.js';
export * from './services/agent/taskTodoRegistry.js';
export * from './services/agent/subagentRegistry.js';

// Agent & Tools
export * from './agent/BaseAgent.js';
export * from './agent/lifecycle/executeGraph.js';
export * from './tools/registry.js';
export * from './tools/task/taskManager.js';
export * from './config/loader.js';
