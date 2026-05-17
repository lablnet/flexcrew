import { safeStorage } from 'electron';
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
  constructor(private readonly directory: string, private readonly encryption: CredentialEncryption = safeStorage,
    private readonly platform: string = process.platform) {}

  available(): boolean {
    return this.encryption.isEncryptionAvailable() &&
      !(this.platform === 'linux' && this.encryption.getSelectedStorageBackend() === 'basic_text');
  }

  private read(): Record<string, string> {
    const filename = path.join(this.directory, 'credentials.enc');
    if (!fs.existsSync(filename)) return {};
    if (!this.available()) throw new Error('Unlock your system keyring to access saved credentials.');
    try {
      const values: unknown = JSON.parse(this.encryption.decryptString(fs.readFileSync(filename)));
      if (!values || typeof values !== 'object' || Array.isArray(values) || Object.values(values).some(value => typeof value !== 'string')) throw new Error('Invalid credential document');
      return values as Record<string, string>;
    } catch {
      throw new Error('Saved credentials could not be unlocked. Check your system keyring.');
    }
  }

  get(id?: string): string | undefined {
    if (!id) return undefined;
    if (this.session.has(id)) return this.session.get(id);
    const values = this.read();
    return Object.hasOwn(values, id) ? values[id] : undefined;
  }

  has(id?: string): boolean {
    try { return !!this.get(id); } catch { return false; }
  }

  put(secret: string, sessionOnly: boolean): string {
    const id = randomUUID();
    if (sessionOnly) this.session.set(id, secret);
    else {
      if (!this.available()) throw new Error('Secure storage is unavailable. Use a session-only key or unlock your system keyring.');
      const values = { ...this.read(), [id]: secret };
      writePrivateFile(path.join(this.directory, 'credentials.enc'), this.encryption.encryptString(JSON.stringify(values)));
    }
    return id;
  }

  remove(id?: string): void {
    if (!id) return;
    if (this.session.delete(id)) return;
    const values = this.read();
    delete values[id];
    writePrivateFile(path.join(this.directory, 'credentials.enc'), this.encryption.encryptString(JSON.stringify(values)));
  }
}
