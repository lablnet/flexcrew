/**
 * Recognises a chat message that hands over a password for a machine ("the root password is
 * Hunter2!", "ssh deploy@1.2.3.4 password: x9y8"). FlexCrew never sends such a message to the model:
 * a password for a machine belongs in the system keyring (Remote machines → Save password…), where
 * only ssh reads it. Pure and conservative, so ordinary talk about passwords (code, "the password
 * field is broken") still goes through.
 */

/** Words that put a message about machines: a host, a login, sudo or an address. */
const MACHINE_CONTEXT = /\b(ssh|sudo|su|root|server|vps|host|machine|login|log ?in|sign ?in|ubuntu|debian|linux|wsl)\b|\b\d{1,3}(?:\.\d{1,3}){3}\b|\b[\w.-]+@[\w.-]+\b/i;

/** "password: x", "password = x", "password is x", "pass x" (with the value captured). */
const PASSWORD_GIVEN = /\b(?:password|passwd|passphrase|pass|pwd)\b\s*(?:(:|=|\bis\b)\s*)?["'`]?([^\s"'`,;]{4,})/gi;

/** Values that are words in a sentence, not secrets. */
const NOT_A_SECRET = /^(?:field|fields|reset|prompt|prompts|manager|policy|login|required|protected|authentication|auth|based|less|word|change|changes|expired|incorrect|wrong|empty|hash|file|again|please|here|there|that|this|with|from|into|only|when|which|should|would|could|needs?)$/i;

/** Whether `text` looks like the user giving a password for a machine in the chat. */
export function looksLikePasswordShare(text: string): boolean {
  if (!MACHINE_CONTEXT.test(text)) return false;
  for (const match of text.matchAll(PASSWORD_GIVEN)) {
    const separator = match[1];
    const value = match[2]!;
    if (NOT_A_SECRET.test(value)) continue;
    // Code assigns from something (`password = form.get("p")`, `pass(...)`): not a value.
    if (/[()[\]{}]|\.\w+$/.test(value) || /^(?:null|none|true|false|undefined|env|process)\b/i.test(value)) continue;
    // With ":" or "=" any value counts; after "is" or nothing, only one that looks like a secret.
    const secretLike = /\d/.test(value) || /[^A-Za-z]/.test(value) || /[a-z][A-Z]|[A-Z][a-z]*[A-Z]/.test(value);
    if (separator === ':' || separator === '=' || secretLike) return true;
  }
  return false;
}

/** What the user is told when such a message is refused. */
export const PASSWORD_IN_CHAT_REFUSAL =
  'This message looks like it contains a password for a machine, so it was not sent. FlexCrew never takes passwords in the chat. ' +
  'Remove the password and send it again, then save it under Remote machines in the command palette (kept in your system keyring) or use an SSH key.';
