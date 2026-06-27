import { useContext } from 'react';
import { SessionTitlesContext } from '../contexts/SessionTitlesContext.js';

/** Chat titles (custom title if set, else the generated one) and renaming. Provided by <App>. */
export function useChatTitles() {
  return useContext(SessionTitlesContext);
}
