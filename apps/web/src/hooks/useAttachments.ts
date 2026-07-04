import { useCallback, useRef, useState } from 'react';
import { attachmentProblem, blobToBase64 } from '../lib/files.js';
import { useApi } from './useApi.js';
import { errorMessage } from './useAsync.js';

export interface PendingAttachment {
  key: string;
  name: string;
  size: number;
  status: 'uploading' | 'ready' | 'error';
  /** Server id once uploaded. */
  id?: string;
  kind?: 'image' | 'file';
  error?: string;
}

/** Files chosen for the next message: uploads them as soon as they are picked and tracks their state. */
export function useAttachments() {
  const api = useApi();
  const [items, setItems] = useState<PendingAttachment[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const counter = useRef(0);

  const patch = useCallback((key: string, change: Partial<PendingAttachment>) => {
    setItems((current) => current.map((item) => (item.key === key ? { ...item, ...change } : item)));
  }, []);

  const add = useCallback(async (files: readonly File[]) => {
    setNotice(null);
    let count = items.length;
    for (const file of files) {
      const problem = attachmentProblem(file, count);
      if (problem) { setNotice(problem); continue; }
      count += 1;
      const key = `a${counter.current += 1}`;
      setItems((current) => [...current, { key, name: file.name, size: file.size, status: 'uploading' }]);
      try {
        const stored = await api.uploadAttachment({ name: file.name, data: await blobToBase64(file) });
        patch(key, { status: 'ready', id: stored.id, kind: stored.kind, name: stored.name });
      } catch (error) {
        patch(key, { status: 'error', error: errorMessage(error) });
      }
    }
  }, [api, items.length, patch]);

  return {
    items,
    notice,
    add,
    // Removing a chip also discards the upload, so abandoned files do not count against the user's storage.
    remove: (key: string) => {
      const item = items.find((candidate) => candidate.key === key);
      if (item?.id) void api.deleteAttachment(item.id).catch(() => undefined);
      setItems((current) => current.filter((candidate) => candidate.key !== key));
    },
    clear: () => { setItems([]); setNotice(null); },
    uploading: items.some((item) => item.status === 'uploading'),
    readyIds: items.filter((item) => item.status === 'ready' && item.id).map((item) => item.id!),
  };
}

export type AttachmentsApi = ReturnType<typeof useAttachments>;
