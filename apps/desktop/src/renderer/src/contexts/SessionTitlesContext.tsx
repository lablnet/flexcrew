import { createContext, type ReactNode } from 'react';

export interface SessionTitlesApi {
  /** Display title for a chat: the saved custom title, else `fallback`. */
  titleFor: (name: string, fallback: string) => string;
  /** Saves a new title (blank clears it). Resolves false if it could not be saved. */
  rename: (name: string, title: string) => Promise<boolean>;
}

const NOOP: SessionTitlesApi = { titleFor: (_name, fallback) => fallback, rename: async () => false };

export const SessionTitlesContext = createContext<SessionTitlesApi>(NOOP);

export function SessionTitlesProvider({ value, children }: { value: SessionTitlesApi; children: ReactNode }) {
  return <SessionTitlesContext.Provider value={value}>{children}</SessionTitlesContext.Provider>;
}
