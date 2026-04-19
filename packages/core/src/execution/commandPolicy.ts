/**
 * Safety policy for shell commands: global blocks and Cowork-mode restrictions.
 */
const BLOCKED_PATTERNS = [
  /\brm\s+-rf\s+\//i,
  /\brm\s+-rf\s+~\b/i,
  /\bmkfs\b/i,
  /\bdd\s+if=/i,
  /\b:\(\)\s*\{\s*:\|:&\s*\}\s*;/,
  /curl\s+[^|]*\|\s*(ba)?sh/i,
  /wget\s+[^|]*\|\s*(ba)?sh/i,
  />\s*\/etc\//i,
  /\bchmod\s+777\s+\//i,
];

const COWORK_BLOCKED = [
  /\bgit\s+push\b/i,
  /\bgit\s+commit\b/i,
  /\bnpm\s+publish\b/i,
  /\bssh\s+/i,
];

/**
 * Agent context used when evaluating command policy.
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export interface PolicyContext {
  agentMode?: string;
  role?: string;
}

/**
 * Evaluate whether a shell command is allowed under policy.
 *
 * @param command Shell command string
 * @param ctx Optional agent mode/role context
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 * @returns Error message if blocked, or null if allowed
 */
export function evaluateCommandPolicy(command: string, ctx: PolicyContext = {}): string | null {
  const trimmed = command.trim();
  if (!trimmed) return 'Empty command';

  for (const pattern of BLOCKED_PATTERNS) {
    if (pattern.test(trimmed)) {
      return `Command blocked by policy: matches dangerous pattern`;
    }
  }

  if (ctx.agentMode === 'cowork' || ctx.role === 'cowork') {
    for (const pattern of COWORK_BLOCKED) {
      if (pattern.test(trimmed)) {
        return `Command blocked for Cowork mode: ${pattern.source}`;
      }
    }
  }

  return null;
}
