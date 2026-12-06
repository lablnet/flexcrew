/**
 * The numbered element table a desktop turn shows the planner (`#N role "name" @ X Y`) and the
 * parser resolves `press #N` against. Built from the target app's accessibility tree, which is
 * app text: names are shown fenced as untrusted, values are never read, and the reference used
 * to act is the host's own `refId`, never anything the app set.
 */

import type { AccessibilityNode, AccessibilityTreeResult, DesktopCaptureResult } from '../../../types/desktopControl.js';
import { describeElement } from '../grammar/elements.js';
import { pixelToGrid } from '../grammar/lineParser.js';
import type { PilotElement, PilotElementTable, Rect } from '../grammar/types.js';

/** Most elements a turn lists; the turn context also caps its lines. */
export const MAX_TABLE_ELEMENTS = 200;
/** Longest name kept per element. */
const MAX_NAME_CHARS = 120;

/** Roles a user acts on; anything else counts only when it offers a press action. */
const ACTIONABLE_ROLES: ReadonlySet<string> = new Set([
  'AXButton', 'AXCheckBox', 'AXRadioButton', 'AXPopUpButton', 'AXMenuButton', 'AXMenuItem', 'AXMenuBarItem',
  'AXComboBox', 'AXTextField', 'AXTextArea', 'AXSecureTextField', 'AXSearchField', 'AXLink', 'AXTab',
  'AXSlider', 'AXIncrementor', 'AXDisclosureTriangle', 'AXSwitch', 'AXSegmentedControl',
]);

export interface PilotElementEntry {
  /** 1-based number shown to the planner. */
  n: number;
  element: PilotElement;
  /** Centre in screenshot pixels. */
  centre: { x: number; y: number };
}

export interface PilotElements extends PilotElementTable {
  readonly entries: readonly PilotElementEntry[];
  /** More elements were on screen than listed, or the tree itself was cut. */
  readonly truncated: boolean;
}

function short(text: string | undefined): string | undefined {
  const value = text?.trim();
  return value ? value.slice(0, MAX_NAME_CHARS) : undefined;
}

function actionable(node: AccessibilityNode): boolean {
  return ACTIONABLE_ROLES.has(node.role) || node.actions.includes('AXPress');
}

/** The element's box (cut to the screenshot) and centre in screenshot pixels, or null when its centre is outside it. */
function placeIn(node: AccessibilityNode, capture: DesktopCaptureResult): { bounds: Rect; centre: { x: number; y: number } } | null {
  const b = node.bounds;
  const area = capture.logicalBounds;
  if (!b || b.width <= 0 || b.height <= 0 || area.width <= 0 || area.height <= 0) return null;
  const cx = b.x + b.width / 2 - area.x;
  const cy = b.y + b.height / 2 - area.y;
  if (cx < 0 || cy < 0 || cx >= area.width || cy >= area.height) return null;
  const sx = capture.imageWidth / area.width;
  const sy = capture.imageHeight / area.height;
  const x = Math.max(0, Math.round((b.x - area.x) * sx));
  const y = Math.max(0, Math.round((b.y - area.y) * sy));
  const right = Math.min(capture.imageWidth, Math.round((b.x + b.width - area.x) * sx));
  const bottom = Math.min(capture.imageHeight, Math.round((b.y + b.height - area.y) * sy));
  return { bounds: { x, y, w: Math.max(1, right - x), h: Math.max(1, bottom - y) }, centre: { x: Math.round(cx * sx), y: Math.round(cy * sy) } };
}

function toElement(node: AccessibilityNode, bounds: Rect): PilotElement {
  const secure = node.isSecure === true || node.role === 'AXSecureTextField';
  return {
    role: node.role,
    // A field's value is never read; only what it is called.
    title: short(node.title),
    label: short(node.description),
    enabled: node.enabled,
    ...(secure ? { subrole: 'AXSecureTextField' } : {}),
    ref: node.refId,
    bounds,
  };
}

/**
 * The table for one screenshot: the actionable controls whose centre is inside it, in tree order,
 * at most `limit`. Its identity is the screenshot's id, so a line written for another look is refused.
 */
export function elementsFromTree(tree: AccessibilityTreeResult, capture: DesktopCaptureResult, limit = MAX_TABLE_ELEMENTS): PilotElements {
  const entries: PilotElementEntry[] = [];
  let more = tree.truncated;
  for (const node of tree.nodes) {
    if (!actionable(node)) continue;
    const place = placeIn(node, capture);
    if (!place) continue;
    if (entries.length >= limit) {
      more = true;
      break;
    }
    entries.push({ n: entries.length + 1, element: toElement(node, place.bounds), centre: place.centre });
  }
  const byNumber = new Map(entries.map((e) => [e.n, e.element]));
  return { entries, truncated: more, table: capture.screenshot_id, get: (n) => byNumber.get(n) };
}

/** One line per element for the planner, with its centre in pixels or on the 0-1000 grid. */
export function elementLines(elements: PilotElements, size: { width: number; height: number }, grid: boolean): string[] {
  return elements.entries.map(({ n, element, centre }) => {
    const x = grid ? pixelToGrid(centre.x, size.width) : centre.x;
    const y = grid ? pixelToGrid(centre.y, size.height) : centre.y;
    return `#${n} ${describeElement(element)}${element.enabled === false ? ' (disabled)' : ''} @ ${x} ${y}`;
  });
}
