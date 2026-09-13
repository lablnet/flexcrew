import { useCallback, useEffect, useState, type KeyboardEvent } from 'react';
import { acceptsSuggestion, visibleSuggestion } from '../lib/promptSuggestion.js';

interface PromptSuggestionOptions {
  sessionName: string;
  draft: string;
  processing: boolean;
  setDraft: (text: string) => void;
  /** The composer's own key handler; it runs for every key that does not accept the suggestion. */
  baseKeyDown: (event: KeyboardEvent<HTMLTextAreaElement>) => void;
}

/**
 * Ghost-text suggestion for the next message. The host offers one after an answer; Tab puts it in
 * the composer (it is never sent for the user), and typing, sending or changing chat drops it.
 */
export function usePromptSuggestion({ sessionName, draft, processing, setDraft, baseKeyDown }: PromptSuggestionOptions) {
  const [suggestion, setSuggestion] = useState<{ sessionName: string; text: string } | null>(null);

  useEffect(() => window.agentApi.onPromptSuggestion(setSuggestion), []);
  // A suggestion belongs to the moment it was made: a new turn or another chat makes it stale.
  useEffect(() => { if (processing) setSuggestion(null); }, [processing]);
  useEffect(() => { setSuggestion(current => (current && current.sessionName !== sessionName ? null : current)); }, [sessionName]);

  const text = visibleSuggestion({ suggestion, sessionName, draft, processing });

  const onKeyDown = useCallback((event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (acceptsSuggestion(event, text)) {
      event.preventDefault();
      setDraft(text);
      setSuggestion(null);
      return;
    }
    baseKeyDown(event);
  }, [text, setDraft, baseKeyDown]);

  return { text, onKeyDown };
}
