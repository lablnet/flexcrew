import { useMemo, type ReactNode } from 'react';
import { ChatHostProvider, type ChatHostApi } from '@flexcrew/ui';
import { apiClient } from '../../hooks/useApi.js';
import { blobToDataUrl } from '../../lib/files.js';
import { modelLabel } from '../../lib/models.js';
import { WebReadAloudButton } from './WebReadAloudButton.js';

const readAttachmentPreview = async (id: string): Promise<string | null> => {
  try { return await blobToDataUrl(await apiClient.attachmentBlob(id)); } catch { return null; }
};

/** Supplies web capabilities (model labels, attachment previews, browser read-aloud) to shared `@flexcrew/ui` chat components. */
export function WebChatHost({ children }: { children: ReactNode }) {
  const value = useMemo<ChatHostApi>(() => ({
    modelLabel,
    readAttachmentPreview,
    ReadAloudButton: WebReadAloudButton,
  }), []);

  return <ChatHostProvider value={value}>{children}</ChatHostProvider>;
}
