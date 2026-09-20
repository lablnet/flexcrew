/** Whether the user is typing into `element` (a text field or an editable region). */
export function isTypingTarget(element: Element | null): boolean {
  if (!element) return false;
  const tag = element.tagName;
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (tag === 'INPUT') return !['button', 'checkbox', 'radio', 'submit', 'reset'].includes((element as HTMLInputElement).type);
  return (element as HTMLElement).isContentEditable === true;
}

/**
 * Whether a prompt that just appeared may take keyboard focus: when nothing has focus, or when
 * focus is in the prompt's own conversation and the user is not typing. Focus elsewhere (another
 * pane, the canvas, the chat list) stays put, so a stray Escape cannot answer the prompt.
 */
export function shouldTakeFocus(active: Element | null, surface: Element | null): boolean {
  if (!active || active.tagName === 'BODY') return true;
  if (isTypingTarget(active)) return false;
  return !!surface && surface.contains(active);
}
