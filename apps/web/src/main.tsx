import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
// Importing the design system applies the persisted theme before first paint.
import { ChatHostProvider } from '@flexcrew/ui';
import { App } from './App.js';
import { apiClient } from './hooks/useApi.js';
import { modelLabel } from './lib/models.js';
import { blobToDataUrl } from './lib/files.js';

/** Image thumbnails in the transcript are fetched with the user's token and shown as data URLs. */
const readAttachmentPreview = async (id: string): Promise<string | null> => {
  try { return await blobToDataUrl(await apiClient.attachmentBlob(id)); } catch { return null; }
};
import './index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ChatHostProvider value={{ modelLabel, readAttachmentPreview }}>
      <App />
    </ChatHostProvider>
  </StrictMode>,
);
