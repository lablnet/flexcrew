/** Authenticated encryption for secrets stored in the database. */
export interface SecretBox {
  encrypt(plaintext: string): string;
  /** Throws when the payload was tampered with or encrypted under another key. */
  decrypt(payload: string): string;
}
