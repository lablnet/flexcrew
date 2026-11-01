import type { DeliverableFile } from '../../../shared/types/chat.js';
import { useState, useCallback, useEffect, useRef } from 'react';
import { subscribeAppCommands } from '../lib/appCommands.js';

export interface UseChatLayoutReturn {
  showPreview: boolean;
  togglePreview: () => void;
  activeArtifactUrl: string | null;
  setActiveArtifactUrl: (url: string | null) => void;
}

export function useChatLayout(deliverables: DeliverableFile[] = [], scope = ''): UseChatLayoutReturn {
  const [showPreview, setShowPreview] = useState(false);
  const [activeArtifactUrl, setActiveArtifactUrl] = useState<string | null>(null);

  const previous = useRef({ scope, paths: new Set(deliverables.map(file => file.path)) });
  useEffect(() => {
    const prior = previous.current;
    if (prior.scope !== scope) setActiveArtifactUrl(null);
    else {
      const added = deliverables.filter(file => !prior.paths.has(file.path));
      const selected = added.find(file => file.purpose !== 'preview') ?? added[0];
      if (selected) setActiveArtifactUrl(selected.path);
      else setActiveArtifactUrl(current => current && deliverables.some(file => file.path === current) ? current : null);
    }
    previous.current = { scope, paths: new Set(deliverables.map(file => file.path)) };
  }, [deliverables, scope]);

  useEffect(() => {
    return subscribeAppCommands(command => {
      if (command.type === 'open-artifacts') setShowPreview(true);
    });
  }, []);

  const togglePreview = useCallback(() => setShowPreview(previous => !previous), []);

  return {
    showPreview,
    togglePreview,
    activeArtifactUrl,
    setActiveArtifactUrl,
  };
}

