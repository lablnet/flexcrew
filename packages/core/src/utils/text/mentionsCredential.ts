/**
 * Whether text is about a credential (a password, passcode, PIN, key, secret, token or one-time
 * code). Pure. Text that Flex Pilot keeps and sends to a model again (its memory, saved routines)
 * is not kept at all when it is, even when no secret is in it yet.
 */

const CREDENTIAL_WORDS = /\b(?:password|passcode|passphrase|pin code|api[ _-]?key|secret|token|2fa|one[- ]time code)s?\b/i;

export function mentionsCredential(text: string): boolean {
  return CREDENTIAL_WORDS.test(text);
}
