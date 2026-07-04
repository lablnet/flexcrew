import {
  DeleteObjectCommand,
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadBucketCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import type { WorkspaceFileInfo, WorkspaceFs } from '../../core/ports/workspaceFs.js';

export interface S3WorkspaceFsOptions {
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  forcePathStyle: boolean;
}

/** Workspace files as S3 objects under `<workspaceKey>/<path>`. Works with S3, R2 and Supabase Storage. */
export class S3WorkspaceFs implements WorkspaceFs {
  private readonly client: S3Client;
  private readonly bucket: string;

  constructor(options: S3WorkspaceFsOptions) {
    this.bucket = options.bucket;
    this.client = new S3Client({
      endpoint: options.endpoint,
      region: options.region,
      forcePathStyle: options.forcePathStyle,
      credentials: { accessKeyId: options.accessKeyId, secretAccessKey: options.secretAccessKey },
    });
  }

  private key(workspaceKey: string, path: string): string {
    return `${workspaceKey}/${path}`;
  }

  async list(workspaceKey: string): Promise<WorkspaceFileInfo[]> {
    const prefix = `${workspaceKey}/`;
    const files: WorkspaceFileInfo[] = [];
    let token: string | undefined;
    do {
      const page = await this.client.send(new ListObjectsV2Command({ Bucket: this.bucket, Prefix: prefix, ContinuationToken: token }));
      for (const object of page.Contents ?? []) {
        if (!object.Key || object.Key === prefix) continue;
        files.push({ path: object.Key.slice(prefix.length), size: object.Size ?? 0, modifiedAt: (object.LastModified ?? new Date(0)).toISOString() });
      }
      token = page.IsTruncated ? page.NextContinuationToken : undefined;
    } while (token);
    return files.sort((a, b) => a.path.localeCompare(b.path));
  }

  async read(workspaceKey: string, path: string): Promise<Buffer | null> {
    try {
      const result = await this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: this.key(workspaceKey, path) }));
      return Buffer.from(await result.Body!.transformToByteArray());
    } catch (error) {
      const name = (error as { name?: string }).name;
      if (name === 'NoSuchKey' || name === 'NotFound') return null;
      throw error;
    }
  }

  async write(workspaceKey: string, path: string, data: Buffer): Promise<void> {
    await this.client.send(new PutObjectCommand({ Bucket: this.bucket, Key: this.key(workspaceKey, path), Body: data }));
  }

  async remove(workspaceKey: string, path: string): Promise<void> {
    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: this.key(workspaceKey, path) }));
  }

  async removeAll(workspaceKey: string): Promise<void> {
    const files = await this.list(workspaceKey);
    for (let i = 0; i < files.length; i += 1000) {
      const batch = files.slice(i, i + 1000);
      await this.client.send(new DeleteObjectsCommand({
        Bucket: this.bucket,
        Delete: { Objects: batch.map((file) => ({ Key: this.key(workspaceKey, file.path) })) },
      }));
    }
  }

  async ping(): Promise<void> {
    await this.client.send(new HeadBucketCommand({ Bucket: this.bucket }));
  }
}
