import { useSyncExternalStore } from 'react';
import { Volume2, Square } from 'lucide-react';

let activeText: string | null = null;
const listeners = new Set<() => void>();

function notify() {
  listeners.forEach((l) => l());
}

function isSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

function isEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  try { return window.localStorage.getItem('flexcrew.web.voice.readAloud') !== 'false'; } catch { return true; }
}

function toggleSpeech(text: string): void {
  if (!isSupported()) return;
  if (activeText === text) {
    window.speechSynthesis.cancel();
    activeText = null;
    notify();
    return;
  }
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.onend = () => { if (activeText === text) { activeText = null; notify(); } };
  utterance.onerror = () => { if (activeText === text) { activeText = null; notify(); } };
  activeText = text;
  notify();
  window.speechSynthesis.speak(utterance);
}

/** Browser SpeechSynthesis "Read aloud" button for `ChatHostProvider`. */
export function WebReadAloudButton({ text }: { text: string }) {
  const current = useSyncExternalStore(
    (cb) => { listeners.add(cb); return () => { listeners.delete(cb); }; },
    () => activeText,
  );
  if (!isSupported() || !isEnabled()) return null;
  const playing = current === text;
  return (
    <button
      type="button"
      onClick={() => toggleSpeech(text)}
      title={playing ? 'Stop reading' : 'Read aloud'}
      aria-label={playing ? 'Stop reading' : 'Read aloud'}
      className="inline-flex cursor-pointer items-center gap-1 rounded-md border-0 bg-transparent px-1.5 py-1 text-2xs text-subtle transition hover:bg-white/[0.06] hover:text-white"
    >
      {playing ? <Square className="h-3 w-3 fill-current" /> : <Volume2 className="h-3 w-3" />}
      <span>{playing ? 'Stop' : 'Listen'}</span>
    </button>
  );
}
