import { useMemo } from 'react';
import type { AttachmentAdapter } from '@flexcrew/client/hooks/usePendingAttachments.js';
import { fileToBase64 } from '../lib/fileToBase64.js';
import type { StagedAttachmentInput } from '../../../shared/types.js';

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