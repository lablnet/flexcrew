const SUPERVISOR_PREFIX_RE = /^\[Supervisor delegated to ([^\]]+)\]\s*\n*/;

export interface ParsedSupervisorDelegation {
  role: string;
  body: string;
}

/**
 * Extract the `[Supervisor delegated to <role>]` prefix from persisted assistant messages
 * so the desktop UI can surface a clean delegation badge instead of raw bracketed text.
 */
export function parseSupervisorDelegation(content: string): ParsedSupervisorDelegation | null {
  const match = SUPERVISOR_PREFIX_RE.exec(content);
  if (!match) return null;
  return {
    role: match[1].trim(),
    body: content.slice(match[0].length),
  };
}
