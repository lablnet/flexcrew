import { useState, useEffect } from 'react';
import { setQAHandler } from '@flexcrew/core/services/agent/qa.js';
import { QAState } from '../types/qa_state.js';
import { AppMode } from '../types/mode.js';

export function useQASession(setMode: (mode: AppMode) => void) {
  const [queue, setQueue] = useState<QAState[]>([]);
  const qaState = queue[0] ?? null;

  useEffect(() => {
    setQAHandler(async (questions) => {
      return new Promise<Record<string, string>>((resolve) => {
        setQueue((prev) => [
          ...prev,
          {
            questions,
            resolve: (answers) => {
              setQueue((current) => {
                const next = current.slice(1);
                if (next.length === 0) setMode('chat');
                return next;
              });
              resolve(answers);
            },
          },
        ]);
        setMode('qa');
      });
    });
    return () => {
      setQAHandler(null);
    };
  }, [setMode]);

  return { qaState };
}