/**
 * Whether a tool step's output reports a failure: an `[ERROR]` result, a non-zero exit, a failed
 * test, a missing command or file, or a step the user denied. One rule for the step's own icon
 * (`useToolOutput`) and for the "… failed" count of a folded group (`toolRuns.ts`).
 */
export function isToolOutputError(content: string): boolean {
  return /^\[ERROR\]/i.test(content) || /Exit:\s*[1-9]/i.test(content)
    || /\[FAIL\]|command not found|No such file or directory|\[DENIED BY USER\]/i.test(content);
}
