import { useState, useEffect } from 'react';
import { setQAHandler } from '@agentbuild/core/services/qa.js';
import { QAState } from '../types.js';
import { AppMode } from './usePlanReview.js';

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