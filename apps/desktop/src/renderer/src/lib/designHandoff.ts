import type { DesignDocument } from '@flexcrew/core/types/design.js';

/** True when at least one artboard has a layer — the earliest point a design can be turned into code. */
export function hasDesignContent(doc: DesignDocument | null | undefined): boolean {
  return !!doc?.artboards.some((artboard) => artboard.elements.length > 0);
}

/** Why the "Code it" action is unavailable right now, or null when it can run. */
export function codeItBlockedReason(doc: DesignDocument | null | undefined, processing: boolean): string | null {
  if (processing) return 'Wait for the design agent to finish.';
  if (!hasDesignContent(doc)) return 'Design something first.';
  return null;
}

/** Plain-language summary of what the design contains, shown beside the call to action. */
export function designSummaryLine(doc: DesignDocument | null | undefined): string {
  if (!doc) return '';
  const screens = doc.artboards.filter((a) => a.elements.length > 0).length;
  const links = doc.artboards.reduce((n, a) => n + a.elements.filter((e) => (e.interactions?.length ?? 0) > 0).length, 0);
  const animated = doc.artboards.reduce((n, a) => n + a.elements.filter((e) => !!e.animation).length, 0);
  const parts = [`${screens} screen${screens === 1 ? '' : 's'}`];
  if (links) parts.push(`${links} link${links === 1 ? '' : 's'}`);
  if (animated) parts.push(`${animated} animation${animated === 1 ? '' : 's'}`);
  return parts.join(' · ');
}
