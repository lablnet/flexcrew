import * as fs from 'node:fs';
import * as path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { getProjectStoreDir } from '../../paths/flexcrewPaths.js';
import { readJsonFile, writeJsonFile } from '../workspace/jsonFileStore.js';
import type { MCPHttpConfig } from '../../types/mcp.js';

export interface ConnectorTokens {
  accessToken: string;
  refreshToken?: string;
  expiresAt?: number;
}

interface SecretCodec {
  encode(value: string): string;
  decode(value: string): string;
}
let codec: SecretCodec | undefined;
/** Desktop supplies OS encryption; CLI uses private workspace files. */
export function setConnectorSecretCodec(value: SecretCodec | undefined): void {
  codec = value;
}

export class ConnectorTokenStore {
  private readonly filename: string;
  constructor(projectRoot: string, name: string, config: MCPHttpConfig) {
    const key = createHash('sha256')
      .update(JSON.stringify([path.resolve(projectRoot), name, config.url, config.oauth]))
      .digest('hex');
    this.filename = path.join(getProjectStoreDir(projectRoot), 'connector-auth', `${key}.json`);
  }

  read(): ConnectorTokens | undefined {
    const saved = readJsonFile<{ encrypted: boolean; data: string } | null>(this.filename, {
      fallback: null,
      throwOnCorrupt: true,
    });
    if (!saved) return;
    if (typeof saved.encrypted !== 'boolean' || typeof saved.data !== 'string')
      throw new Error('Invalid connector credential document.');
    if (saved.encrypted && !codec)
      throw new Error('Open FlexCrew desktop to unlock this connector.');
    const value: unknown = JSON.parse(saved.encrypted ? codec!.decode(saved.data) : saved.data);
    if (value === null) return;
    if (
      !value ||
      typeof value !== 'object' ||
      !('accessToken' in value) ||
      typeof value.accessToken !== 'string'
    )
      throw new Error('Invalid connector credentials. Sign in again.');
    if (
      ('refreshToken' in value &&
        value.refreshToken !== undefined &&
        typeof value.refreshToken !== 'string') ||
      ('expiresAt' in value &&
        value.expiresAt !== undefined &&
        (typeof value.expiresAt !== 'number' || !Number.isFinite(value.expiresAt)))
    )
      throw new Error('Invalid connector credential expiry or refresh token.');
    return value as ConnectorTokens;
  }

  save(tokens: ConnectorTokens): void {
    const json = JSON.stringify(tokens);
    writeJsonFile(
      this.filename,
      { encrypted: !!codec, data: codec ? codec.encode(json) : json },
      { mode: 0o600 }
    );
  }

  revision(): string {
    return fs.existsSync(this.filename)
      ? createHash('sha256').update(fs.readFileSync(this.filename)).digest('hex')
      : 'empty';
  }

  /** Synchronous compare/write prevents an in-flight refresh from undoing a disconnect. */
  saveIfUnchanged(tokens: ConnectorTokens, revision: string): void {
    if (this.revision() !== revision)
      throw new Error('Connector credentials changed. Sign in again.');
    this.save(tokens);
  }

  clear(): void {
    // Retain only a random generation marker so even an initially empty sign-in is invalidated.
    writeJsonFile(
      this.filename,
      { encrypted: false, data: 'null', generation: randomUUID() },
      { mode: 0o600 }
    );
  }
}
