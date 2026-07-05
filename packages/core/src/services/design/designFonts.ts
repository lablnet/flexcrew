/** Font stacks for rendered designs. */
export const DEFAULT_FONT_STACK = 'Inter, system-ui, sans-serif';

const GENERIC_FAMILIES = /(^|,)\s*(sans-serif|serif|monospace|system-ui|cursive|fantasy|ui-[a-z-]+)\s*(,|$)/i;

/**
 * Agent-supplied families often name one font with no fallback (e.g. "SF Pro Display"), which the
 * browser renders in a wide serif and breaks the layout. Always end the stack with a generic family.
 */
export function withFontFallback(family: string | undefined): string {
  const value = family?.trim();
  if (!value) return DEFAULT_FONT_STACK;
  return GENERIC_FAMILIES.test(value) ? value : `${value}, system-ui, sans-serif`;
}
