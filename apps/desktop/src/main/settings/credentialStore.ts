import { createRequire } from 'node:module';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { randomUUID } from 'node:crypto';
import { writePrivateFile } from '@flexcrew/core/services/settings/store.js';

export interface CredentialEncryption {
  isEncryptionAvailable(): boolean;
  getSelectedStorageBackend(): string;
  encryptString(value: string): Buffer;
  decryptString(value: Buffer): string;
}

export class CredentialStore {
  private readonly session = new Map<string, string>();
  private readonly encryption: CredentialEncryption;
  constructor(
    private readonly directory: string,
    encryption?: CredentialEncryption,
    private readonly platform: string = process.platform
  ) {
    // Resolve the native adapter only when no backend was injected (unit tests need no Electron binary).
    this.encryption =
      encryption ??
      createRequire(typeof __filename === 'string' ? __filename : import.meta.url)('electron')
        .safeStorage;
  }

  available(): boolean {
    return (
      this.encryption.isEncryptionAvailable() &&
      !(this.platform === 'linux' && this.encryption.getSelectedStorageBackend() === 'basic_text')
    );
  }

  encrypt(value: string): string {
    if (!this.available()) throw new Error('Unlock your system keyring before signing in.');
    return this.encryption.encryptString(value).toString('base64');
  }

  decrypt(value: string): string {
    if (!this.available()) throw new Error('Unlock your system keyring.');
    return this.encryption.decryptString(Buffer.from(value, 'base64'));
  }

  private read(): Record<string, string> {
    const filename = path.join(this.directory, 'credentials.enc');
    if (!fs.existsSync(filename)) return {};
    if (!this.available())
      throw new Error('Unlock your system keyring to access saved credentials.');
    try {
      const values: unknown = JSON.parse(this.encryption.decryptString(fs.readFileSync(filename)));
      if (
        !values ||
        typeof values !== 'object' ||
        Array.isArray(values) ||
        Object.values(values).some((value) => typeof value !== 'string')
      )
        throw new Error('Invalid credential document');
      return values as Record<string, string>;
    } catch {
      throw new Error('Saved credentials could not be unlocked. Check your system keyring.');
    }
  }

  /**
   * True when a saved-keys file exists but cannot be opened, for example because it was encrypted
   * by another install of the app (another data folder, so another encryption key). Nothing can be
   * saved then, because every save reads the file first; `startFresh` is the way out.
   */
  locked(): boolean {
    if (!fs.existsSync(this.file) || !this.available()) return false;
    try {
      this.read();
      return false;
    } catch {
      return true;
    }
  }

  /**
   * Moves an unreadable saved-keys file aside as `credentials.enc.bak-<time>` so new keys can be
   * saved. The old file is never deleted: if it can be unlocked again (on the install that wrote it),
   * nothing is lost. Does nothing when the file can be read. Returns the backup's file name.
   */
  startFresh(now: Date = new Date()): string | undefined {
    if (!this.locked()) return undefined;
    const stamp = now.toISOString().replace(/[:.]/g, '-');
    const backup = `credentials.enc.bak-${stamp}`;
    fs.renameSync(this.file, path.join(this.directory, backup));
    return backup;
  }

  private get file(): string {
    return path.join(this.directory, 'credentials.enc');
  }

  get(id?: string): string | undefined {
    if (!id) return undefined;
    if (this.session.has(id)) return this.session.get(id);
    const values = this.read();
    return Object.hasOwn(values, id) ? values[id] : undefined;
  }

  has(id?: string): boolean {
    try {
      return !!this.get(id);
    } catch {
      return false;
    }
  }

  put(secret: string, sessionOnly: boolean): string {
    const id = randomUUID();
    if (sessionOnly) this.session.set(id, secret);
    else {
      if (!this.available())
        throw new Error(
          'Secure storage is unavailable. Use a session-only key or unlock your system keyring.'
        );
      const values = { ...this.read(), [id]: secret };
      writePrivateFile(
        path.join(this.directory, 'credentials.enc'),
        this.encryption.encryptString(JSON.stringify(values))
      );
    }
    return id;
  }

  remove(id?: string): void {
    if (!id) return;
    if (this.session.delete(id)) return;
    const values = this.read();
    delete values[id];
    writePrivateFile(
      path.join(this.directory, 'credentials.enc'),
      this.encryption.encryptString(JSON.stringify(values))
    );
  }

  /** Bind a legacy credential in place without leaving an unscoped copy behind. */
  replace(id: string, secret: string): void {
    if (this.session.has(id)) {
      this.session.set(id, secret);
      return;
    }
    const values = this.read();
    if (!Object.hasOwn(values, id)) throw new Error('Credential no longer exists.');
    writePrivateFile(
      path.join(this.directory, 'credentials.enc'),
      this.encryption.encryptString(JSON.stringify({ ...values, [id]: secret }))
    );
  }
}
