/**
 * Rules for organising the chat list by hand: named groups within a project, and nesting a chat
 * under another (the same parent link a fork or a nested chat has). Pure and without Node imports,
 * because the renderer checks a name the same way before it asks the host.
 */
export const CHAT_GROUP_LIMITS = { nameChars: 60, chainSteps: 64 } as const;

/** A group name as typed, tidied (spaces collapsed); null for an empty name, which means "no group". */
export function parseChatGroup(value: unknown): { ok: true; group: string | null } | { ok: false; reason: string } {
  if (value === null || value === undefined) return { ok: true, group: null };
  if (typeof value !== 'string') return { ok: false, reason: 'A group name is text.' };
  const group = value.replace(/\s+/g, ' ').trim();
  if (!group) return { ok: true, group: null };
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(group)) return { ok: false, reason: 'A group name cannot contain control characters.' };
  if (group.length > CHAT_GROUP_LIMITS.nameChars) return { ok: false, reason: `A group name can be at most ${CHAT_GROUP_LIMITS.nameChars} characters.` };
  return { ok: true, group };
}

/**
 * Whether making `parent` the parent of `child` would close a loop: `child` is `parent` itself or
 * one of `parent`'s ancestors. A chain longer than the limit counts as a loop, so a damaged record
 * can never make a walk run forever.
 */
export function nestWouldLoop(child: string, parent: string, parentOf: (name: string) => string | undefined): boolean {
  let current: string | undefined = parent;
  for (let step = 0; current; step++) {
    if (current === child || step >= CHAT_GROUP_LIMITS.chainSteps) return true;
    current = parentOf(current);
  }
  return false;
}
