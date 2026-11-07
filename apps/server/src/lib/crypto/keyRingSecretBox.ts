import type { SecretBox } from '../../core/ports/secretBox.js';

/**
 * Encrypts with the current key and decrypts with the current key first, then each older key.
 * That lets a new `SECRETS_MASTER_KEY` be rolled out while stored secrets are still under the old one.
 */
export class KeyRingSecretBox implements SecretBox {
  constructor(private readonly current: SecretBox, private readonly previous: readonly SecretBox[] = []) {}

  encrypt(plaintext: string): string { return this.current.encrypt(plaintext); }

  decrypt(payload: string): string {
    try { return this.current.decrypt(payload); } catch (error) {
      for (const old of this.previous) {
        try { return old.decrypt(payload); } catch { /* try the next key */ }
      }
      throw error;
    }
  }

  /** True when the payload only opens with an older key, so it should be written again. */
  needsRotation(payload: string): boolean {
    try { this.current.decrypt(payload); return false; } catch { return true; }
  }
}
