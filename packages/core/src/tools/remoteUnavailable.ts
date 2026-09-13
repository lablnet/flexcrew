/** The answer of a local-only tool in a chat whose folder is on another machine: say so and point to the shell. */
export function remoteUnavailable(tool: string, hint: string): string {
  return `[ERROR] ${tool} is not available for a chat on a remote machine yet. Use run_shell instead (${hint}).`;
}
