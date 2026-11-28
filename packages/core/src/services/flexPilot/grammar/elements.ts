/**
 * How accessibility elements are named and described to the user and the
 * safety rules. Every value comes from the target app: callers treat the
 * results as untrusted app text.
 */

import { quote } from './text.js';
import type { ParsedLine, PilotCommand, PilotElement } from './types.js';
import { ELEMENT_REF_VERBS } from './verbs.js';

const NAME_KEYS = ['title', 'label', 'placeholder', 'help', 'id'] as const;
const DESCRIBE_NAME_CHARS = 80;

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

/** The element's visible name: title, label, placeholder, help, then id. */
export function elementName(element: PilotElement): string {
  for (const key of NAME_KEYS) {
    const value = text(element[key]);
    if (value) return value;
  }
  return '';
}

/** `AXButton` -> `button`, `AXTextField` -> `textfield`. */
export function elementRole(element: PilotElement): string {
  const role = text(element.role);
  return (role.startsWith('AX') ? role.slice(2) : role).toLowerCase() || 'element';
}

/** `button "Send"`, or `button in "Message actions"` for an unnamed element. */
export function describeElement(element: PilotElement): string {
  const name = elementName(element);
  if (name) return `${elementRole(element)} ${quote(name.slice(0, DESCRIBE_NAME_CHARS))}`;
  const ancestor = text(element.ancestor);
  if (ancestor) return `${elementRole(element)} in ${quote(ancestor.slice(0, DESCRIBE_NAME_CHARS))}`;
  return elementRole(element);
}

/**
 * Every name the element goes by, for name-based safety rules: an icon button
 * titled "🗑" may have the id "delete-button". Falls back to the ancestor.
 */
export function elementNames(element: PilotElement): string[] {
  const names = NAME_KEYS.map((key) => text(element[key])).filter(Boolean);
  const ancestor = text(element.ancestor);
  return names.length === 0 && ancestor ? [ancestor] : names;
}

/** Title and text of the dialog the element sits in, or "". */
export function elementDialog(element: PilotElement): string {
  return text(element.dialog);
}

/** The element a command refers to, if any. */
export function commandElement(command: ParsedLine): PilotElement | undefined {
  if (command.kind !== 'command' || !ELEMENT_REF_VERBS.has(command.verb)) return undefined;
  return 'element' in command.args ? command.args.element : undefined;
}

/** The line plus what an element id stands for: `press #12 (button "Send")`. */
export function describeCommand(command: PilotCommand): string {
  const element = commandElement(command);
  return element ? `${command.raw} (${describeElement(element)})` : command.raw;
}
