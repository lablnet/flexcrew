/**
 * Where Return may send. Return in a chat composer sends, in a form submits,
 * in a terminal runs the line; in a search or address field it only searches
 * or loads, and in a document or code editor it starts a new line. The gate
 * asks before Return in anything but the last two kinds.
 *
 * Roles are what clients report: macOS AX roles, and `field`, `combobox`,
 * `document` from Windows UIA and Linux AT-SPI. All element text is untrusted.
 */

import { elementNames } from '../grammar/elements.js';
import type { PilotElement } from '../grammar/types.js';

const TEXT_INPUT_ROLES: ReadonlySet<string> = new Set(['AXTextField', 'AXTextArea', 'AXSearchField', 'AXComboBox', 'field', 'combobox', 'document']);
const SINGLE_LINE_ROLES: ReadonlySet<string> = new Set(['AXTextField', 'AXSearchField', 'AXComboBox', 'field', 'combobox']);
const MULTILINE_ROLES: ReadonlySet<string> = new Set(['AXTextArea', 'document']);
/** Browser address bars, by exact identifier or exact accessible name only ("Email address" is a form field). */
const ADDRESS_BAR_IDS: ReadonlySet<string> = new Set(['web_browser_address_and_search_field', 'urlbar-input']);
const ADDRESS_BAR_NAMES: ReadonlySet<string> = new Set(['address and search bar', 'search or enter address']);

/** Document apps (macOS bundle ids): Return in any text area starts a new line, unless it reads like a chat or terminal. */
const DOCUMENT_APPS: ReadonlySet<string> = new Set([
  'com.apple.notes', 'com.apple.textedit', 'com.apple.iwork.pages', 'com.microsoft.word', 'md.obsidian', 'net.shinyfrog.bear',
]);
/** Code editors also hold AI chat boxes and terminals; only the editor itself, named as one, is exempt. */
const CODE_EDITOR_APPS: ReadonlySet<string> = new Set([
  'com.apple.dt.xcode', 'com.microsoft.vscode', 'com.todesktop.230313mzl4w4u92', 'com.jetbrains.intellij',
  'com.jetbrains.intellij.ce', 'com.jetbrains.pycharm', 'com.jetbrains.pycharm.ce', 'com.jetbrains.webstorm',
  'com.jetbrains.goland', 'com.jetbrains.clion', 'com.jetbrains.rider', 'com.jetbrains.rubymine', 'com.jetbrains.phpstorm',
  'com.jetbrains.datagrip', 'com.jetbrains.rustrover', 'com.sublimetext.3', 'com.sublimetext.4',
]);
const CODE_EDITOR_AREA = /^(?:source editor|editor content|editor for)(?![\p{L}\p{N}_])/iu;
const CHAT_LIKE = /(?<![\p{L}\p{N}_])(?:chat|message|reply|comment|ask|prompt|agent|composer|copilot|assistant|send|question|post|write|input)/iu;
const TERMINAL_LIKE = /(?<![\p{L}\p{N}_])(?:terminal|console|shell|bash|zsh|fish|powershell|pwsh|cmd|ssh|tty)(?![\p{L}\p{N}_])/iu;

const str = (value: unknown) => (typeof value === 'string' ? value.trim() : '');

/** A real search field or a browser's address bar: its Return searches or loads. */
export function isSearchOrAddressField(element: PilotElement): boolean {
  const role = str(element.role);
  if (role === 'AXSearchField') return true;
  if (!SINGLE_LINE_ROLES.has(role)) return false;
  if (ADDRESS_BAR_IDS.has(str(element.id).toLowerCase())) return true;
  return elementNames(element).some((n) => ADDRESS_BAR_NAMES.has(n.toLowerCase()));
}

/** The element's names and what is around it: ancestor, dialog, layer, client context. */
export function elementSurroundings(element: PilotElement): string[] {
  const out = elementNames(element);
  for (const key of ['ancestor', 'dialog', 'layer', 'context'] as const) {
    const value = str(element[key]);
    if (value) out.push(value);
  }
  return out;
}

/**
 * A multi-line text area where Return starts a new line: in a document app
 * any one, in a code editor only the editor itself, and never one that (or
 * whose surroundings) reads like a chat, a prompt or a terminal.
 */
export function isEditorTextArea(element: PilotElement, app: string | null | undefined): boolean {
  const bundle = (app ?? '').toLowerCase();
  if (!(DOCUMENT_APPS.has(bundle) || CODE_EDITOR_APPS.has(bundle)) || !MULTILINE_ROLES.has(str(element.role))) return false;
  // "terminal_output" is a terminal.
  const around = elementSurroundings(element).map((n) => n.replace(/_/g, ' '));
  if (around.some((n) => CHAT_LIKE.test(n) || TERMINAL_LIKE.test(n))) return false;
  if (CODE_EDITOR_APPS.has(bundle)) return elementNames(element).some((n) => CODE_EDITOR_AREA.test(n));
  return true;
}

/**
 * A text input whose Return can send or submit: every text input but a
 * single-line search or address field and, with `app` (its bundle id), a
 * text area or document in an editor app.
 */
export function returnMaySend(element: PilotElement | undefined, app?: string | null): boolean {
  if (!element || typeof element !== 'object') return false;
  if (!TEXT_INPUT_ROLES.has(str(element.role)) || isSearchOrAddressField(element)) return false;
  return !isEditorTextArea(element, app);
}
