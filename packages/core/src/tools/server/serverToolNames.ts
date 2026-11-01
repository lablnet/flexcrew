/** The tools that work on saved remote machines. Dependency-free so role policies and tests can read it. */
export const SERVER_TOOL_NAMES = [
  'remote_machines',
  'server_overview',
  'server_logs',
  'server_processes',
  'server_service',
  'server_packages',
  'server_read_file',
  'server_write_file',
  'server_run',
  'server_watch_logs',
] as const;
