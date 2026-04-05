import { useState, useCallback } from 'react';

export function useProcessing() {
  const [processing, setProcessing] = useState(false);
  const [processingStatus, setProcessingStatus] = useState('Agent is working on your request...');

  const updateProcessing = useCallback((proc: boolean, status: string = 'Agent is working on your request...') => {
    setProcessing(proc);
    setProcessingStatus(status);
  }, []);

  return { processing, processingStatus, updateProcessing, setProcessingStatus };
}