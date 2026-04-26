import { useState, useEffect } from 'react';
import { setQAHandler } from '@agentbuild/core/services/agent/qa.js';
import { QAState } from '../types/qa_state.js';
import { AppMode } from '../types/mode.js';

export function useQASession(setMode: (mode: AppMode) => void) {
  const [qaState, setQAState] = useState<QAState | null>(null);

  useEffect(() => {
    setQAHandler(async (questions) => {
      return new Promise<Record<string, string>>((resolve) => {
        setQAState({
          questions,
          resolve: (answers) => {
            setMode('chat');
            setQAState(null);
            resolve(answers);
          }
        });
        setMode('qa');
      });
    });
  }, [setMode]);

  return { qaState };
}