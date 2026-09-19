/**
 * Where the agent's approvals and questions are shown. They appear inside the conversation that
 * asked, like a chat message, when that conversation is on screen; otherwise (Settings covering
 * the app, a page without a chat, Side Chat closed) they fall back to a dialog so nothing waits
 * unseen. During a full-screen call the call view shows approvals itself.
 */

/** A conversation view that can show prompts inline. */
export type PromptSurface = 'chat' | 'side-chat';

export type PromptPlacement = 'inline' | 'dialog' | 'call';

/** Mounted inline views per surface (a count, since a view can remount before the old one unmounts). */
export type MountedSurfaces = Readonly<Record<PromptSurface, number>>;

export const NO_SURFACES: MountedSurfaces = { 'chat': 0, 'side-chat': 0 };

/** The conversation a prompt belongs to. */
export function promptSurface(prompt: { sideChat?: boolean }): PromptSurface {
  return prompt.sideChat ? 'side-chat' : 'chat';
}

export interface PlacementContext {
  mounted: MountedSurfaces;
  /** Something hides the conversation, such as the Settings page. */
  covered: boolean;
  /** The full-screen call view is open. */
  inCall: boolean;
}

export function promptPlacement(kind: 'approval' | 'question', prompt: { sideChat?: boolean }, context: PlacementContext): PromptPlacement {
  // The call view has its own approval card; questions still need the app (as before).
  if (kind === 'approval' && context.inCall) return 'call';
  if (context.covered || context.inCall) return 'dialog';
  return context.mounted[promptSurface(prompt)] > 0 ? 'inline' : 'dialog';
}

/** `mounted` after a view of `surface` mounts (`delta` 1) or unmounts (`delta` -1). */
export function countSurface(mounted: MountedSurfaces, surface: PromptSurface, delta: 1 | -1): MountedSurfaces {
  return { ...mounted, [surface]: Math.max(0, mounted[surface] + delta) };
}
