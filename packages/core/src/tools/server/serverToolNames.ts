/**
 * The Server agent's own tools. Dependency-free so role policies (`agent/roles.ts`) can read it while
 * modules are still loading. The tools themselves are given only to the Server role
 * (`agent/graph/builder.ts`), never to other agents.
 */
export const SERVER_TOOL_NAMES = [
  'server_overview',
  'server_logs',
  'server_processes',
  'server_service',
  'server_packages',
  'server_read_file',
  'server_write_file',
  'server_watch_logs',
] as const;
