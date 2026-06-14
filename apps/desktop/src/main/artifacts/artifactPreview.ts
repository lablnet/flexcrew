import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { extractDocxMarkdown, extractPptxSlides } from '@flexcrew/core/utils/officeXml.js';

const MIME: Record<string, string> = {
  '.pdf': 'application/pdf', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.gif': 'image/gif', '.webp': 'image/webp', '.svg': 'image/svg+xml',
};
const MAX_PREVIEW_BYTES = 25 * 1024 * 1024;

async function readBoundedBytes(file: string): Promise<Buffer> {
  const handle = await fs.open(file, 'r');
  try {
    const stat = await handle.stat();
    if (!stat.isFile() || stat.size > MAX_PREVIEW_BYTES) {
      throw new Error('Preview must be a regular file no larger than 25 MB.');
    }
    const bytes = Buffer.alloc(stat.size);
    let offset = 0;
    while (offset < bytes.length) {
      const { bytesRead } = await handle.read(bytes, offset, bytes.length - offset, offset);
      if (!bytesRead) break;
      offset += bytesRead;
    }
    return bytes.subarray(0, offset);
  } finally {
    await handle.close();
  }
}

/** The caller resolves and authorizes the workspace path before this bounded binary read. */
export async function artifactPreviewData(file: string): Promise<string> {
  const ext = path.extname(file).toLowerCase();
  if (ext === '.docx') {
    return extractDocxMarkdown(await readBoundedBytes(file));
  }
  if (ext === '.pptx') {
    return JSON.stringify(await extractPptxSlides(await readBoundedBytes(file)));
  }

  const mime = MIME[ext];
  if (!mime) throw new Error('Only images, PDFs, DOCX, and PPTX support binary previews.');
  const bytes = await readBoundedBytes(file);
  return `data:${mime};base64,${bytes.toString('base64')}`;
}
