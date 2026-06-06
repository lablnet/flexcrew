/**
 * Hook for artifact inspection, content loading, and external execution.
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
import { useState, useEffect, useCallback } from 'react';

export type ArtifactKind = 'markdown' | 'pdf' | 'image' | 'docx' | 'xlsx' | 'generic';

export interface UseArtifactViewerReturn {
  fileName: string;
  fullPath: string;
  content: string;
  loading: boolean;
  error: string | null;
  copied: boolean;
  kind: ArtifactKind;
  copyContent: () => Promise<void>;
  openExternal: () => Promise<void>;
  revealInFinder: () => Promise<void>;
}

export function detectArtifactKind(filePath: string): ArtifactKind {
  const ext = filePath.split('.').pop()?.toLowerCase() || '';
  if (['md', 'markdown', 'txt'].includes(ext)) return 'markdown';
  if (ext === 'pdf') return 'pdf';
  if (['png', 'jpg', 'jpeg', 'gif', 'svg', 'webp'].includes(ext)) return 'image';
  if (['doc', 'docx'].includes(ext)) return 'docx';
  if (['xls', 'xlsx', 'csv'].includes(ext)) return 'xlsx';
  return 'generic';
}

export function useArtifactViewer(artifactPath: string | null): UseArtifactViewerReturn {
  const [content, setContent] = useState<string>('');
  const [fullPath, setFullPath] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<boolean>(false);

  const kind = artifactPath ? detectArtifactKind(artifactPath) : 'generic';
  const fileName = artifactPath ? (artifactPath.split(/[/\\]/).pop() || artifactPath) : '';

  useEffect(() => {
    if (!artifactPath) {
      setContent('');
      setFullPath('');
      setLoading(false);
      setError(null);
      return;
    }

    let isMounted = true;
    setLoading(true);
    setError(null);

    // If it's a binary file like docx/xlsx, we only resolve path without reading full text
    if (kind === 'docx' || kind === 'xlsx' || kind === 'pdf' || kind === 'image') {
      window.agentApi
        ?.readWorkspaceFile(artifactPath)
        .then((res) => {
          if (!isMounted) return;
          setFullPath(res.fullPath || artifactPath);
          setLoading(false);
        })
        .catch(() => {
          if (!isMounted) return;
          setFullPath(artifactPath);
          setLoading(false);
        });
      return () => {
        isMounted = false;
      };
    }

    // For markdown or text files, read file contents
    window.agentApi
      ?.readWorkspaceFile(artifactPath)
      .then((res) => {
        if (!isMounted) return;
        setContent(res.content || '');
        setFullPath(res.fullPath || artifactPath);
        setLoading(false);
      })
      .catch((err) => {
        if (!isMounted) return;
        const msg = err instanceof Error ? err.message : String(err);
        setError(msg.replace(/^Error invoking remote method '[^']+': (?:Error: )?/, ''));
        setLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [artifactPath, kind]);

  const copyContent = useCallback(async () => {
    if (!content) return;
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard error
    }
  }, [content]);

  const openExternal = useCallback(async () => {
    const target = fullPath || artifactPath;
    if (target && window.agentApi?.openPathExternal) {
      await window.agentApi.openPathExternal(target);
    }
  }, [fullPath, artifactPath]);

  const revealInFinder = useCallback(async () => {
    const target = fullPath || artifactPath;
    if (!target) return;
    if (window.agentApi?.showItemInFolder) {
      await window.agentApi.showItemInFolder(target);
    } else if (window.agentApi?.openPathExternal) {
      const parentDir = target.replace(/[/\\][^/\\]+$/, '');
      await window.agentApi.openPathExternal(parentDir);
    }
  }, [fullPath, artifactPath]);

  return {
    fileName,
    fullPath,
    content,
    loading,
    error,
    copied,
    kind,
    copyContent,
    openExternal,
    revealInFinder,
  };
}

