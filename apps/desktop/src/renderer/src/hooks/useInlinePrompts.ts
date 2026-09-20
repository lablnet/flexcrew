import { useContext, useEffect } from 'react';
import { InlinePromptsContext } from '../contexts/InlinePromptsContext.js';
import { promptSurface, type PromptSurface } from '../lib/pendingPrompts.js';

/**
 * The approval and questions a conversation view should show inline. While the view is mounted
 * it counts as on screen, so the app shows these here instead of in a dialog.
 */
export function useInlinePrompts(surface: PromptSurface) {
  const api = useContext(InlinePromptsContext);
  const register = api?.register;
  useEffect(() => register?.(surface), [register, surface]);

  const mine = <T extends { sideChat?: boolean }>(prompt: T | null | undefined) =>
    prompt && promptSurface(prompt) === surface ? prompt : null;
  return {
    approval: mine(api?.approval),
    qa: mine(api?.qa),
    progress: api?.progress,
    approve: api?.approve,
    submitQA: api?.submitQA,
    cancelQA: api?.cancelQA,
  };
}
