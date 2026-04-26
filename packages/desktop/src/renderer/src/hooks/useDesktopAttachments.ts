import { useMemo } from 'react';
import type { AttachmentAdapter } from '@agentbuild/client/hooks/usePendingAttachments.js';
import type { StagedAttachmentInput } from '../../../shared/types.js';

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result;
      if (typeof result !== 'string') {
        reject(new Error('Failed to read file'));
        return;
      }
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}

export function useDesktopAttachments(
  sessionName: string,
  options?: { allowDirectory?: boolean },
): AttachmentAdapter | null {
  return useMemo(() => {
    if (!sessionName) return null;
    return {
      sessionName,
      pickFiles: () => window.agentApi.pickAttachmentFiles(sessionName),
      pickDirectory: options?.allowDirectory
        ? () => window.agentApi.pickAttachmentDirectory(sessionName)
        : undefined,
      stageFromFiles: async (files: File[]) => {
        const blobs: StagedAttachmentInput[] = await Promise.all(
          files.map(async (file) => ({
            name: file.name,
            mimeType: file.type || undefined,
            data: await fileToBase64(file),
          })),
        );
        return window.agentApi.stageAttachmentBlobs(sessionName, blobs);
      },
    };
  }, [sessionName, options?.allowDirectory]);
}