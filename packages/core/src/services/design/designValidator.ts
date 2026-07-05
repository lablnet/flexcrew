import type { DesignArtboard, DesignDocument, DesignElement } from '../../types/design.js';
import { checkArtboardLayout } from './designLayout.js';
import { summarizeMotion } from './designMotion.js';
import { validatePrototype } from './designPrototype.js';

export type DesignIssueSeverity = 'error' | 'warning';

export interface DesignIssue {
  severity: DesignIssueSeverity;
  artboardId: string;
  artboardName: string;
  elementId?: string;
  elementName?: string;
  message: string;
}

const CONTAINER_TYPES = new Set(['frame', 'group']);

function label(el: DesignElement): string {
  return el.name ?? el.type;
}

/** Resolve absolute x/y of an element by walking the parent chain. Returns null on cycle. */
function resolveAbsolute(
  el: DesignElement,
  byId: Map<string, DesignElement>,
  seen = new Set<string>(),
): { x: number; y: number } | null {
  if (seen.has(el.id)) return null;
  seen.add(el.id);
  if (!el.parentId) return { x: el.x, y: el.y };
  const parent = byId.get(el.parentId);
  if (!parent) return { x: el.x, y: el.y };
  const parentAbs = resolveAbsolute(parent, byId, seen);
  if (!parentAbs) return null;
  return { x: parentAbs.x + el.x, y: parentAbs.y + el.y };
}

function validateArtboard(artboard: DesignArtboard): DesignIssue[] {
  const issues: DesignIssue[] = [];
  const base = { artboardId: artboard.id, artboardName: artboard.name };
  const elements = artboard.elements;
  const byId = new Map<string, DesignElement>();

  // Duplicate ids
  for (const el of elements) {
    if (byId.has(el.id)) {
      issues.push({
        ...base,
        severity: 'error',
        elementId: el.id,
        elementName: label(el),
        message: `Duplicate element id "${el.id}" — ids must be unique.`,
      });
    }
    byId.set(el.id, el);
  }

  for (const el of elements) {
    const elBase = { ...base, elementId: el.id, elementName: label(el) };

    // Missing name
    if (!el.name) {
      issues.push({ ...elBase, severity: 'warning', message: `Element has no name — add a descriptive name for the layers panel.` });
    }

    // Zero / negative size
    if (el.width <= 0 || el.height <= 0) {
      issues.push({ ...elBase, severity: 'error', message: `Invalid size ${el.width}×${el.height} — width and height must be positive.` });
    }

    // Empty text
    if (el.type === 'text' && (!el.text || el.text.trim() === '')) {
      issues.push({ ...elBase, severity: 'warning', message: `Text element has no text content.` });
    }

    // Parent checks
    if (el.parentId) {
      const parent = byId.get(el.parentId);
      if (!parent) {
        issues.push({ ...elBase, severity: 'error', message: `parentId "${el.parentId}" references a non-existent element (orphaned layer).` });
      } else if (!CONTAINER_TYPES.has(parent.type)) {
        issues.push({ ...elBase, severity: 'error', message: `parentId "${el.parentId}" points to a "${parent.type}" — only frame/group can contain children.` });
      } else {
        // Cycle detection (bounds are reported by the layout checker with real text heights)
        if (resolveAbsolute(el, byId) === null) {
          issues.push({ ...elBase, severity: 'error', message: `Circular parent reference detected — element is its own ancestor.` });
        }
      }
    }

    // Empty container (warning)
    if (CONTAINER_TYPES.has(el.type)) {
      const hasChildren = elements.some((c) => c.parentId === el.id);
      if (!hasChildren) {
        issues.push({ ...elBase, severity: 'warning', message: `Empty ${el.type} — has no child elements.` });
      }
    }
  }

  return issues;
}

/** Layout collisions found by the geometry checker, as validator issues. */
function layoutIssues(artboard: DesignArtboard): DesignIssue[] {
  const names = new Map(artboard.elements.map((e) => [e.id, label(e)]));
  return checkArtboardLayout(artboard).map((p) => ({
    severity: p.severity,
    artboardId: artboard.id,
    artboardName: artboard.name,
    elementId: p.elementId,
    elementName: names.get(p.elementId),
    message: p.message,
  }));
}

/** Nudges toward interactive, animated designs: warnings only, never errors. */
function motionIssues(doc: DesignDocument): DesignIssue[] {
  const all = doc.artboards.flatMap((a) => a.elements);
  if (all.length === 0) return [];
  const first = doc.artboards[0];
  const base = { severity: 'warning' as const, artboardId: first.id, artboardName: first.name };
  const { animated, interactive } = summarizeMotion(all);
  const issues: DesignIssue[] = [];
  if (animated === 0) {
    issues.push({ ...base, message: 'No element has an animation. Add entrance animations (fade-in/slide-up with staggered delayMs) and micro-interactions where sensible.' });
  }
  if (doc.artboards.length > 1 && interactive === 0) {
    issues.push({ ...base, message: 'Multiple screens but no click interactions. Link buttons and nav items to artboards via interactions:[{action:"navigate",targetArtboardId}].' });
  }
  return issues;
}

function emptyArtboardIssues(doc: DesignDocument): DesignIssue[] {
  if (doc.artboards.length < 2 && doc.artboards.every((a) => a.elements.length === 0)) return [];
  return doc.artboards
    .filter((a) => a.elements.length === 0)
    .map((a) => ({
      severity: 'error' as const,
      artboardId: a.id,
      artboardName: a.name,
      message: `Artboard "${a.name}" is empty. Fill it with the screen's elements or delete it with remove_artboard_ids:["${a.id}"] — never leave placeholder artboards.`,
    }));
}

export function validateDesignDocument(doc: DesignDocument): DesignIssue[] {
  return [
    ...emptyArtboardIssues(doc),
    ...doc.artboards.flatMap(validateArtboard),
    ...doc.artboards.flatMap(layoutIssues),
    ...validatePrototype(doc).map((p): DesignIssue => ({ ...p })),
    ...motionIssues(doc),
  ];
}

export function formatDesignIssues(issues: DesignIssue[]): string {
  if (issues.length === 0) {
    return '[OK] No structural issues found. The design is well-formed.';
  }
  const errors = issues.filter((i) => i.severity === 'error');
  const warnings = issues.filter((i) => i.severity === 'warning');
  const lines: string[] = [];
  lines.push(`Found ${errors.length} error(s) and ${warnings.length} warning(s):`);
  for (const i of issues) {
    const where = i.elementName ? `[${i.artboardName} › ${i.elementName}]` : `[${i.artboardName}]`;
    lines.push(`${i.severity === 'error' ? 'ERROR' : 'warn '} ${where} ${i.message}`);
  }
  if (errors.length > 0) {
    lines.push('\nFix all ERRORs with update_design_canvas, then validate again. Address warnings where they affect visual quality.');
  }
  return lines.join('\n');
}
