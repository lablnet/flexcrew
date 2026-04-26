import type { DesignArtboard, DesignDocument, DesignElement } from '../../types/design.js';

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
        // Cycle detection
        const abs = resolveAbsolute(el, byId);
        if (abs === null) {
          issues.push({ ...elBase, severity: 'error', message: `Circular parent reference detected — element is its own ancestor.` });
        } else {
          // Child overflow beyond parent bounds (warning)
          if (el.x < 0 || el.y < 0 || el.x + el.width > parent.width || el.y + el.height > parent.height) {
            issues.push({
              ...elBase,
              severity: 'warning',
              message: `Extends outside parent "${label(parent)}" bounds (parent is ${parent.width}×${parent.height}, child at ${el.x},${el.y} size ${el.width}×${el.height}).`,
            });
          }
        }
      }
    } else {
      // Root element outside artboard bounds (warning)
      if (el.x < 0 || el.y < 0 || el.x + el.width > artboard.width || el.y + el.height > artboard.height) {
        issues.push({
          ...elBase,
          severity: 'warning',
          message: `Extends outside artboard bounds (artboard ${artboard.width}×${artboard.height}, element at ${el.x},${el.y} size ${el.width}×${el.height}).`,
        });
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

export function validateDesignDocument(doc: DesignDocument): DesignIssue[] {
  return doc.artboards.flatMap(validateArtboard);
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
