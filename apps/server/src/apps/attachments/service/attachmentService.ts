import { ApiError } from '../../../core/errors/ApiError.js';
import type { Database } from '../../../core/ports/database.js';
import type { WorkspaceFs } from '../../../core/ports/workspaceFs.js';
import { getAttachment, getUnsent, insertAttachment, linkToMessage, listForChat, listStaleUnsent, removeByIds, removeUnsent, totalBytes, type Attachment } from '../model/attachmentModel.js';

export interface AttachmentLimits {
  maxBytes: number;
  userQuotaBytes: number;
  maxPerMessage: number;
}

/** Magic-number checks: the claimed type must match the bytes, so a script cannot pose as an image. */
const IMAGE_SIGNATURES: Array<{ mime: string; matches: (b: Buffer) => boolean }> = [
  { mime: 'image/png', matches: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  { mime: 'image/jpeg', matches: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { mime: 'image/gif', matches: (b) => b.subarray(0, 4).toString('latin1') === 'GIF8' },
  { mime: 'image/webp', matches: (b) => b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP' },
];

/** Characters that make a name unsafe in headers, logs or UIs. */
// eslint-disable-next-line no-control-regex
const UNSAFE_NAME = /[\u0000-\u001f\u007f\\/"<>|?*]/g;

export function cleanFileName(name: string): string {
  const cleaned = name.replace(UNSAFE_NAME, '_').replace(/^\.+/, '').trim().slice(0, 120);
  return cleaned || 'attachment';
}

export class AttachmentService {
  constructor(private readonly db: Database, private readonly fs: WorkspaceFs, private readonly limits: AttachmentLimits) {}

  private key(userId: string): string { return `attachments/${userId}`; }

  async upload(userId: string, input: { name: string; data: string }): Promise<Attachment> {
    const bytes = Buffer.from(input.data, 'base64');
    if (!bytes.length) throw ApiError.badRequest('The file is empty');
    if (bytes.length > this.limits.maxBytes) throw new ApiError('That file is too large', 413, 'file_too_large');
    const image = IMAGE_SIGNATURES.find((signature) => signature.matches(bytes));
    // Anything that is not a recognised image must be readable text; binary files are rejected rather than guessed at.
    if (!image && (bytes.includes(0) || !isValidUtf8(bytes))) throw new ApiError('Only images and text files can be attached', 415, 'unsupported_type');

    const attachment = await this.db.transaction(async (tx) => {
      await tx.query(`select pg_advisory_xact_lock(hashtext('att:' || $1))`, [userId]);
      if ((await totalBytes(tx, userId)) + bytes.length > this.limits.userQuotaBytes) {
        throw new ApiError('Attachment storage quota exceeded', 413, 'quota_exceeded');
      }
      return insertAttachment(tx, userId, {
        name: cleanFileName(input.name), mime: image?.mime ?? 'text/plain', kind: image ? 'image' : 'file', size: bytes.length,
      });
    });
    try {
      await this.fs.write(this.key(userId), attachment.id, bytes);
    } catch (error) {
      await this.db.query('delete from public.attachments where id = $1', [attachment.id]);
      throw error;
    }
    return attachment;
  }

  async read(userId: string, id: string): Promise<{ attachment: Attachment; data: Buffer }> {
    const attachment = await getAttachment(this.db, userId, id);
    const data = attachment ? await this.fs.read(this.key(userId), id) : null;
    if (!attachment || !data) throw ApiError.notFound('Attachment not found');
    return { attachment, data };
  }

  /** Loads attachments for a message about to be sent. Unknown, foreign or already-sent ids are rejected together. */
  async resolveForSend(userId: string, ids: readonly string[]): Promise<Array<{ attachment: Attachment; data: Buffer }>> {
    if (!ids.length) return [];
    const unique = [...new Set(ids)];
    if (unique.length > this.limits.maxPerMessage) throw ApiError.badRequest(`Attach at most ${this.limits.maxPerMessage} files per message`);
    const found = await getUnsent(this.db, userId, unique);
    if (found.length !== unique.length) throw ApiError.notFound('Attachment not found');
    return Promise.all(unique.map(async (id) => ({
      attachment: found.find((candidate) => candidate.id === id)!,
      data: (await this.fs.read(this.key(userId), id)) ?? Buffer.alloc(0),
    })));
  }

  /** Discards an attachment the user attached but did not send (stored bytes and record). Sent attachments are kept. */
  async discard(userId: string, id: string): Promise<void> {
    if (!(await removeUnsent(this.db, userId, id))) throw ApiError.notFound('Attachment not found');
    await this.fs.remove(this.key(userId), id);
  }

  /** Removes every attachment sent in a chat; call before deleting the chat so storage and quota are released. */
  async deleteForChat(userId: string, chatId: string): Promise<void> {
    const ids = await listForChat(this.db, userId, chatId);
    for (const id of ids) await this.fs.remove(this.key(userId), id);
    await removeByIds(this.db, userId, ids);
  }

  /** Periodic cleanup of files that were uploaded but never sent. */
  async purgeUnsent(olderThanHours: number): Promise<number> {
    const stale = await listStaleUnsent(this.db, olderThanHours, 500);
    for (const { id, userId } of stale) {
      await this.fs.remove(this.key(userId), id);
      await removeByIds(this.db, userId, [id]);
    }
    return stale.length;
  }

  link(userId: string, ids: readonly string[], messageId: string): Promise<void> {
    return ids.length ? linkToMessage(this.db, userId, ids, messageId) : Promise.resolve();
  }
}

function isValidUtf8(bytes: Buffer): boolean {
  try { new TextDecoder('utf-8', { fatal: true }).decode(bytes); return true; } catch { return false; }
}
