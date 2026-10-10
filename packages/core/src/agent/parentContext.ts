/**
 * Module-scoped parent agent context for delegation and subagent spawning.
 */
import type { ParentAgentContext } from '../types/parent_context.js';
import { AsyncLocalStorage } from 'node:async_hooks';

export type { ParentAgentContext } from '../types/parent_context.js';

let parentContext: ParentAgentContext | null = null;
const scopedParent = new AsyncLocalStorage<ParentAgentContext>();

/** Keep specialist calls within the conversation that started the tool. */
export function withParentAgentContext<T>(context: ParentAgentContext, operation: () => T): T {
  return scopedParent.run(context, operation);
}

/** Run `operation` without the calling tool's context, for work started on behalf of another chat. */
export function withoutParentAgentContext<T>(operation: () => T): T {
  return scopedParent.exit(operation);
}

/** Tool workspaces use only call-scoped context; direct host calls retain their configured workspace. */
export function getScopedParentAgentContext(): ParentAgentContext | null {
  return scopedParent.getStore() ?? null;
}

/**
 * Set the active parent agent context (or clear it).
 *
 * @param ctx Parent context, or null to clear
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export function setParentAgentContext(ctx: ParentAgentContext | null): void {
  parentContext = ctx;
}

/**
 * Get the current parent agent context, if any.
 *
 * @returns Parent context or null
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export function getParentAgentContext(): ParentAgentContext | null {
  return scopedParent.getStore() ?? parentContext;
}
