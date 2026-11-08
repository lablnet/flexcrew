/** A tiny bus so the agent host can say "a turn ended" without importing the sync code (which imports the host). */
type Listener = (sessionName: string) => void;
const listeners = new Set<Listener>();

export const chatTurnEnded = {
  on(listener: Listener): () => void { listeners.add(listener); return () => listeners.delete(listener); },
  emit(sessionName: string): void { for (const l of listeners) { try { l(sessionName); } catch { /* sync must never break a turn */ } } },
};
