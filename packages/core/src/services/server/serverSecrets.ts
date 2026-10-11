/**
 * What the Server agent may not read or write, and how secret values are hidden in what it does read.
 * Everything the agent reads goes to the model provider, so private keys and password stores are
 * refused outright and values that look like credentials are masked before the text leaves the tool.
 * The rules are deliberately broad: masking a harmless value costs little, sending a secret cannot be undone.
 */
import * as path from 'node:path';
import { untrustedPageContent } from '../agent/untrustedContent.js';

const SECRET_FILES = new Set([
  '/etc/shadow', '/etc/shadow-', '/etc/gshadow', '/etc/gshadow-', '/etc/security/opasswd', '/etc/master.passwd',
]);
const SECRET_FOLDERS = ['/etc/ssl/private/', '/etc/pki/tls/private/', '/root/.gnupg/'];
const SECRET_NAMES = new Set(['.git-credentials', '.netrc', '.pgpass', '.my.cnf', '.htpasswd', 'credentials', '.vault-token']);
const SECRET_EXTENSIONS = ['.key', '.p12', '.pfx', '.jks', '.keystore', '.gpg', '.asc'];

/** Whether a path on the machine holds secrets the agent must never read. */
export function isSecretPath(file: string): boolean {
  if (SECRET_FILES.has(file) || SECRET_FOLDERS.some(folder => file.startsWith(folder))) return true;
  const name = path.posix.basename(file);
  if (SECRET_NAMES.has(name) || SECRET_EXTENSIONS.some(ext => name.endsWith(ext))) return true;
  // SSH private keys: `~/.ssh/id_*` and the host keys, but not their `.pub` halves.
  if (!name.endsWith('.pub') && (/^id_/.test(name) && file.includes('/.ssh/') || /^ssh_host_.*_key$/.test(name))) return true;
  // Another process's view of the filesystem: `/proc/<pid>/root/etc/shadow` is `/etc/shadow`.
  if (/^\/proc\/[^/]+\/(?:root|cwd)(?:\/|$)/.test(file)) return true;
  // A process environment, also per thread (`/proc/<pid>/task/<tid>/environ`).
  if (/^\/proc\/.+\/environ$/.test(file)) return true;
  return false;
}

/**
 * Files the agent may read but must not write: a mistake there can lock everyone out of the machine,
 * and the safe tools for them (visudo, passwd) check the result before saving it.
 */
export function isProtectedFromWriting(file: string): boolean {
  return isSecretPath(file) || file === '/etc/sudoers' || file.startsWith('/etc/sudoers.d/') || file === '/etc/passwd' || file === '/etc/group';
}

export const SECRET_PATH_REFUSAL = 'That file holds secrets (private keys or passwords), so it is never read or sent to the model. Ask the user to check it themselves.';
export const PROTECTED_WRITE_REFUSAL = 'That file controls who can log in or use sudo. Ask the user to change it in their own terminal with visudo, passwd or vipw, which check the result first.';

const HIDDEN = '[hidden]';
const KEY_WORDS = 'pass|pwd|secret|token|api[_-]?key|apikey|access[_-]?key|private[_-]?key|client[_-]?secret|credentials?|auth[_-]?key';
// `NAME=value`, `name: value`, `name = "value"` where the name mentions a credential. The name is kept.
const ASSIGNMENT = new RegExp(`^(\\s*(?:export\\s+)?[\\w.-]*(?:${KEY_WORDS})[\\w.-]*\\s*[:=]\\s*)(\\S.*)$`, 'gim');
// The same inside a line (`... password=abc&user=x`, a log line or a query string), only for `=`.
const INLINE = new RegExp(`\\b([\\w.-]*(?:${KEY_WORDS})[\\w.-]*=)("[^"]*"|'[^']*'|[^\\s&,;]+)`, 'gi');
// A quoted or bare key with `:`, `=`, `=>` or `,` before a value, anywhere in a line: JSON
// (`"password": "x"`), PHP (`define('DB_PASSWORD', 'x')`, `'password' => 'x'`), YAML and INI.
const QUOTED_PAIR = new RegExp(`(["']?[\\w.-]*(?:${KEY_WORDS})[\\w.-]*["']?\\s*(?:=>|[:=,])\\s*)("[^"]*"|'[^']*'|[^\\s"',;&)}\\]]+)`, 'gi');
// An XML or HTML element named after a credential: `<password>x</password>`.
const XML_ELEMENT = new RegExp(`<([\\w:.-]*(?:${KEY_WORDS})[\\w:.-]*)>[^<]*</\\1>`, 'gi');
const PRIVATE_KEY = /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z0-9 ]*PRIVATE KEY-----|$)/g;
const URL_PASSWORD = /\b([a-z][a-z0-9+.-]*:\/\/[^\s:/@]+:)[^\s@/]+@/gi;
const BEARER = /\b(authorization:\s*(?:bearer|basic|token)\s+)\S+/gi;

/** The text with private keys, credential values, passwords in URLs and authorization headers replaced by `[hidden]`. */
export function maskSecrets(text: string): string {
  return text
    .replace(PRIVATE_KEY, '[private key hidden]')
    .replace(URL_PASSWORD, `$1${HIDDEN}@`)
    .replace(BEARER, `$1${HIDDEN}`)
    .replace(XML_ELEMENT, `<$1>${HIDDEN}</$1>`)
    .replace(ASSIGNMENT, `$1${HIDDEN}`)
    .replace(QUOTED_PAIR, (whole, name: string, value: string) => (value.includes(HIDDEN) ? whole : `${name}${HIDDEN}`))
    .replace(INLINE, (whole, name: string, value: string) => (value === HIDDEN ? whole : `${name}${HIDDEN}`));
}

/**
 * `run_shell` output in a Server chat or helper, as the model may see it: secrets masked and fenced
 * as text from the machine, like the server tools' own output. Other chats get it unchanged.
 */
export function shellOutputForRole(role: string | undefined, machine: string | undefined, text: string): string {
  if (role !== 'server') return text;
  return untrustedPageContent(`Command output (from ${machine ?? 'the machine'})`, maskSecrets(text));
}
