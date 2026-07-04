import { useState } from 'react';
import type { ProviderInfo } from '../lib/models.js';
import type { ProviderKeyView } from '../lib/types.js';

/** Form state for one provider card. The API key field is write-only and cleared after saving. */
export function useProviderDraft(info: ProviderInfo, saved: ProviderKeyView | undefined, save: (input: { apiKey?: string; baseUrl?: string }) => Promise<boolean>) {
  const [apiKey, setApiKey] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const effectiveBaseUrl = baseUrl || saved?.baseUrl || '';

  const ready = (info.needsKey ? Boolean(apiKey) || Boolean(saved?.hasKey) : true) && (info.needsBaseUrl ? Boolean(effectiveBaseUrl) : true) && (Boolean(apiKey) || Boolean(baseUrl));

  return {
    apiKey, setApiKey, baseUrl: effectiveBaseUrl, setBaseUrl, ready,
    submit: async () => {
      const ok = await save({ ...(apiKey ? { apiKey } : {}), ...(effectiveBaseUrl && info.needsBaseUrl ? { baseUrl: effectiveBaseUrl } : {}) });
      if (ok) { setApiKey(''); setBaseUrl(''); }
    },
  };
}
