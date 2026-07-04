import { useCallback, useState } from 'react';
import { useApi } from './useApi.js';
import { errorMessage, useLoader } from './useAsync.js';

/** Profile name, data export and account deletion. */
export function useAccount(email: string | undefined, onDeleted: () => void) {
  const api = useApi();
  const { data: profile, loading, error: loadError, reload } = useLoader(() => api.me(), [api]);
  const [name, setName] = useState<string | null>(null);
  const [busy, setBusy] = useState<'save' | 'export' | 'delete' | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [confirmEmail, setConfirmEmail] = useState('');

  const shownName = name ?? profile?.displayName ?? '';
  const dirty = name !== null && name.trim() !== (profile?.displayName ?? '');

  const run = useCallback(async (kind: 'save' | 'export' | 'delete', work: () => Promise<void>) => {
    setBusy(kind); setError(null); setMessage(null);
    try { await work(); } catch (e) { setError(errorMessage(e)); } finally { setBusy(null); }
  }, []);

  return {
    loading, error: error ?? loadError, message, busy,
    name: shownName, setName, dirty,
    save: () => run('save', async () => { await api.updateProfile(shownName.trim() || null); setName(null); await reload(); setMessage('Saved.'); }),
    exportData: () => run('export', async () => {
      const url = URL.createObjectURL(await api.exportData());
      const link = document.createElement('a');
      link.href = url; link.download = 'flexcrew-export.json'; link.click();
      URL.revokeObjectURL(url);
    }),
    confirming, startDelete: () => { setConfirming(true); setConfirmEmail(''); setError(null); },
    cancelDelete: () => setConfirming(false),
    confirmEmail, setConfirmEmail,
    canDelete: confirmEmail.trim().toLowerCase() === (email ?? '').toLowerCase() && confirmEmail.length > 0 && busy === null,
    confirmDelete: () => run('delete', async () => { await api.deleteAccount(confirmEmail); setConfirming(false); onDeleted(); }),
  };
}
