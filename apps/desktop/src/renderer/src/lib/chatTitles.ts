/**
 * Chat titles used to be local aliases in localStorage. They now live in the project database
 * (sessions.title). These helpers only read and clear the old map so it can be imported once.
 */
const KEY = 'flexcrew.chatTitles.v1';

export function readLegacyChatTitles(): Record<string, string> {
  try {
    const raw = JSON.parse(window.localStorage.getItem(KEY) ?? '{}');
    if (!raw || typeof raw !== 'object') return {};
    return Object.fromEntries(Object.entries(raw).filter(([, v]) => typeof v === 'string' && (v as string).trim())) as Record<string, string>;
  } catch { return {}; }
}

export function clearLegacyChatTitles(): void {
  try { window.localStorage.removeItem(KEY); } catch { /* ignore */ }
}
