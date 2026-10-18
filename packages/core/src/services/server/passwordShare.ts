/**
 * Finds a password for a machine, or a private key, in a chat message ("the root password is
 * Hunter2!", "ssh deploy@1.2.3.4 password: x9y8", a pasted `-----BEGIN … PRIVATE KEY-----` block) and
 * takes it out before the message goes anywhere. The message is still sent, with `******` in place of
 * the secret, so neither the model nor the chat history ever holds it; the host keeps the removed
 * secret in memory for a short while, so it can be used for what the user meant (saved in the
 * keyring for a machine the agent adds) without the model seeing it. Pure and conservative, so
 * ordinary talk about passwords (code, "the password field is broken") is left alone.
 */

/** What replaces a removed secret in the message. */
export const REMOVED_SECRET = '******';

/** Words that put a message about machines: a host, a login, sudo or an address. */
const MACHINE_CONTEXT = /\b(ssh|sudo|su|root|server|vps|host|machine|login|log ?in|sign ?in|ubuntu|debian|linux|wsl)\b|\b\d{1,3}(?:\.\d{1,3}){3}\b|\b[\w.-]+@[\w.-]+\b/i;

/** "password: x", "password = x", "password is x", "pass x" (the value is group 2). */
const PASSWORD_GIVEN = /\b(?:password|passwd|passphrase|pass|pwd)\b\s*(?:(:|=|\bis\b)\s*)?["'`]?([^\s"'`,;]{4,})/gi;

/** A pasted private key, whole. */
const PRIVATE_KEY_BLOCK = /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g;

/** Values that are words in a sentence, not secrets. */
const NOT_A_SECRET = /^(?:field|fields|reset|prompt|prompts|manager|policy|login|required|protected|authentication|auth|based|less|word|change|changes|expired|incorrect|wrong|empty|hash|file|again|please|here|there|that|this|with|from|into|only|when|which|should|would|could|needs?)$/i;

/** Whether a captured value is a password, not a word or code. */
function isPasswordValue(separator: string | undefined, value: string): boolean {
  if (value === REMOVED_SECRET || NOT_A_SECRET.test(value)) return false;
  // Code assigns from something (`password = form.get("p")`, `pass(...)`): not a value.
  if (/[()[\]{}]|\.\w+$/.test(value) || /^(?:null|none|true|false|undefined|env|process)\b/i.test(value)) return false;
  // With ":" or "=" any value counts; after "is" or nothing, only one that looks like a secret.
  const secretLike = /\d/.test(value) || /[^A-Za-z]/.test(value) || /[a-z][A-Z]|[A-Z][a-z]*[A-Z]/.test(value);
  return separator === ':' || separator === '=' || secretLike;
}

export interface RedactedMessage {
  /** The message as it may be sent and kept, secrets replaced by `******`. */
  text: string;
  /** Passwords taken out, in order. */
  passwords: string[];
  /** How many private keys were taken out. */
  privateKeys: number;
}

/** The message with machine passwords and private keys taken out. Unchanged when there are none. */
export function redactPasswordShare(text: string): RedactedMessage {
  let privateKeys = 0;
  let result = text.replace(PRIVATE_KEY_BLOCK, () => { privateKeys += 1; return REMOVED_SECRET; });
  const passwords: string[] = [];
  if (MACHINE_CONTEXT.test(result)) {
    result = result.replace(PASSWORD_GIVEN, (whole, separator: string | undefined, value: string) => {
      if (!isPasswordValue(separator, value)) return whole;
      passwords.push(value);
      return whole.slice(0, whole.length - value.length) + REMOVED_SECRET;
    });
  }
  return { text: result, passwords, privateKeys };
}

/** Whether `text` holds a machine password or a private key. */
export function looksLikePasswordShare(text: string): boolean {
  const found = redactPasswordShare(text);
  return found.passwords.length > 0 || found.privateKeys > 0;
}

/** What the user is told after a secret was taken out of their message. */
export function removedSecretNotice(found: Pick<RedactedMessage, 'passwords' | 'privateKeys'>): string {
  const what = [found.passwords.length ? (found.passwords.length === 1 ? 'a password' : `${found.passwords.length} passwords`) : '', found.privateKeys ? 'a private key' : '']
    .filter(Boolean).join(' and ');
  const use = found.passwords.length
    ? ' If you asked to save a machine, its password goes straight into your system keyring.'
    : ' Give the path of the key file instead of its contents.';
  return `FlexCrew took ${what} out of your message and sent the rest with ****** in its place. The assistant never sees it and it is not kept in the chat.${use}`;
}
