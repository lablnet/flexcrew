/** Whether the user is typing into `element` (a text field or an editable region). */
export function isTypingTarget(element: Element | null): boolean {
  if (!element) return false;
  const tag = element.tagName;
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (tag === 'INPUT') return !['button', 'checkbox', 'radio', 'submit', 'reset'].includes((element as HTMLInputElement).type);
  return (element as HTMLElement).isContentEditable === true;
}
