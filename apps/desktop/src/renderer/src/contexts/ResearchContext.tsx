import { createContext, useContext } from 'react';
import type { ResearchMode } from '../hooks/useResearchMode.js';

const OFF: ResearchMode = { available: false, on: false, busy: false, error: '', toggle: () => {} };

/** The open chat's Research switch, provided once by `AppProviders` for the composer. */
export const ResearchContext = createContext<ResearchMode>(OFF);

export function useResearch(): ResearchMode {
  return useContext(ResearchContext);
}
