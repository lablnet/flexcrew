/**
 * Prototype flow rules: which screen a prototype starts on, where a click leads, and what is
 * wrong with the declared flows. Pure functions, shared by the HTML export and the validator.
 */
import type {
  DesignArtboard,
  DesignDocument,
  DesignElement,
  DesignInteraction,
  DesignTransition,
} from '../../types/design.js';

export const DEFAULT_TRANSITION: DesignTransition = 'slide-left';
export const DEFAULT_TRANSITION_MS = 320;
const MAX_TRANSITION_MS = 3000;

export type PrototypeStep =
  | { kind: 'goto'; artboardId: string; transition: DesignTransition; durationMs: number; history: string[] }
  | { kind: 'url'; url: string }
  | { kind: 'none'; history: string[] };

/** The artboard a prototype opens on. */
export function resolveStartArtboard(doc: DesignDocument): DesignArtboard {
  return doc.artboards.find((a) => a.id === doc.startArtboardId) ?? doc.artboards[0];
}

/** Only web links are followed from a prototype. */
export function safeExternalUrl(url: string | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.toString() : null;
  } catch {
    return null;
  }
}

export function clickInteraction(el: DesignElement): DesignInteraction | undefined {
  return el.interactions?.find((i) => i.trigger === 'click');
}

/** Opposite direction for the screen being left when going back. */
export function reverseTransition(transition: DesignTransition): DesignTransition {
  switch (transition) {
    case 'slide-left':
      return 'slide-right';
    case 'slide-right':
      return 'slide-left';
    case 'slide-up':
      return 'slide-down';
    case 'slide-down':
      return 'slide-up';
    default:
      return transition;
  }
}

/**
 * Resolves a click into the next prototype state. `history` is the stack of screens visited before
 * `currentId` (most recent last); navigating pushes, going back pops.
 */
export function resolveInteraction(
  doc: DesignDocument,
  currentId: string,
  history: string[],
  interaction: DesignInteraction,
): PrototypeStep {
  const durationMs = Math.min(MAX_TRANSITION_MS, Math.max(0, interaction.durationMs ?? DEFAULT_TRANSITION_MS));
  if (interaction.action === 'open-url') {
    const url = safeExternalUrl(interaction.url);
    return url ? { kind: 'url', url } : { kind: 'none', history };
  }
  if (interaction.action === 'back') {
    if (history.length === 0) return { kind: 'none', history };
    const previous = history[history.length - 1];
    return {
      kind: 'goto',
      artboardId: previous,
      transition: reverseTransition(interaction.transition ?? DEFAULT_TRANSITION),
      durationMs,
      history: history.slice(0, -1),
    };
  }
  const target = doc.artboards.find((a) => a.id === interaction.targetArtboardId);
  if (!target || target.id === currentId) return { kind: 'none', history };
  return {
    kind: 'goto',
    artboardId: target.id,
    transition: interaction.transition ?? DEFAULT_TRANSITION,
    durationMs,
    history: [...history, currentId],
  };
}

export interface PrototypeIssue {
  severity: 'error' | 'warning';
  artboardId: string;
  artboardName: string;
  elementId?: string;
  message: string;
}

/** Artboards reachable from the start screen by following navigate interactions. */
export function reachableArtboards(doc: DesignDocument): Set<string> {
  const reached = new Set<string>();
  const queue = [resolveStartArtboard(doc)?.id].filter((id): id is string => !!id);
  while (queue.length) {
    const id = queue.pop()!;
    if (reached.has(id)) continue;
    reached.add(id);
    const board = doc.artboards.find((a) => a.id === id);
    for (const el of board?.elements ?? []) {
      for (const i of el.interactions ?? []) {
        if (i.action === 'navigate' && i.targetArtboardId) queue.push(i.targetArtboardId);
      }
    }
  }
  return reached;
}

/** Checks declared prototype flows: dangling targets, unreachable screens, missing links. */
export function validatePrototype(doc: DesignDocument): PrototypeIssue[] {
  const issues: PrototypeIssue[] = [];
  const ids = new Set(doc.artboards.map((a) => a.id));

  if (doc.startArtboardId && !ids.has(doc.startArtboardId)) {
    const first = doc.artboards[0];
    issues.push({
      severity: 'error',
      artboardId: first?.id ?? '',
      artboardName: first?.name ?? '',
      message: `startArtboardId "${doc.startArtboardId}" does not exist.`,
    });
  }

  for (const board of doc.artboards) {
    for (const el of board.elements) {
      for (const i of el.interactions ?? []) {
        const base = { artboardId: board.id, artboardName: board.name, elementId: el.id };
        if (i.action === 'navigate' && (!i.targetArtboardId || !ids.has(i.targetArtboardId))) {
          issues.push({
            ...base,
            severity: 'error',
            message: `"${el.name ?? el.id}" navigates to missing artboard "${i.targetArtboardId ?? ''}". Existing ids: ${[...ids].join(', ')}.`,
          });
        }
        if (i.action === 'open-url' && !safeExternalUrl(i.url)) {
          issues.push({ ...base, severity: 'error', message: `"${el.name ?? el.id}" has an invalid or non-http(s) url.` });
        }
      }
    }
  }

  if (doc.artboards.length > 1) {
    const reached = reachableArtboards(doc);
    for (const board of doc.artboards) {
      if (!reached.has(board.id)) {
        issues.push({
          severity: 'warning',
          artboardId: board.id,
          artboardName: board.name,
          message: `Screen "${board.name}" cannot be reached from the start screen — link a button or nav item to it.`,
        });
      }
    }
  }
  return issues;
}
