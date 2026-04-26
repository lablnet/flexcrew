import type { DesignElement } from '@agentbuild/core/types/design.js';

export function layerLabel(el: DesignElement): string {
  if (el.name?.trim()) return el.name.trim();
  const short = el.id.length > 8 ? el.id.slice(-6) : el.id;
  return `${el.type} · ${short}`;
}

/** Top of list = highest zIndex (Figma-style). */
export function sortLayersTopFirst(elements: DesignElement[]): DesignElement[] {
  return [...elements].sort((a, b) => (b.zIndex ?? 0) - (a.zIndex ?? 0));
}

export function moveLayerZIndex(
  elements: DesignElement[],
  id: string,
  direction: 'up' | 'down',
): DesignElement[] {
  const sorted = sortLayersTopFirst(elements);
  const idx = sorted.findIndex((e) => e.id === id);
  if (idx < 0) return elements;
  const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
  if (swapIdx < 0 || swapIdx >= sorted.length) return elements;
  const current = sorted[idx];
  const neighbor = sorted[swapIdx];
  const currentZ = current.zIndex ?? sorted.length - idx;
  const neighborZ = neighbor.zIndex ?? sorted.length - swapIdx;
  return elements.map((e) => {
    if (e.id === current.id) return { ...e, zIndex: neighborZ };
    if (e.id === neighbor.id) return { ...e, zIndex: currentZ };
    return e;
  });
}

export function nextZIndex(elements: DesignElement[]): number {
  if (elements.length === 0) return 1;
  return Math.max(...elements.map((e) => e.zIndex ?? 0)) + 1;
}