/**
 * Hook for artifact inspection, content loading, and external execution.
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
import { useState, useEffect, useCallback, useRef } from 'react';
import type { PptxSlide } from '@flexcrew/core/utils/officeXml.js';

export type ArtifactKind = 'markdown' | 'pdf' | 'image' | 'docx' | 'pptx' | 'xlsx' | 'generic';

export interface UseArtifactViewerReturn {
  fileName: string;
  fullPath: string;
  fileUrl: string;
  content: string;
  pptxSlides: PptxSlide[];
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
  if (['ppt', 'pptx'].includes(ext)) return 'pptx';
  if (['xls', 'xlsx', 'csv'].includes(ext)) return 'xlsx';
  return 'generic';
}

function parsePptxSlides(raw: string): PptxSlide[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as PptxSlide[]) : [];
  } catch {
    return [];
  }
}

export function useArtifactViewer(artifactPath: string | null): UseArtifactViewerReturn {
  const [fileUrl, setFileUrl] = useState('');
  const [content, setContent] = useState<string>('');
  const [fullPath, setFullPath] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<boolean>(false);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (copyTimer.current) clearTimeout(copyTimer.current); }, []);

  const kind = artifactPath ? detectArtifactKind(artifactPath) : 'generic';
  const fileName = artifactPath ? (artifactPath.split(/[/\\]/).pop() || artifactPath) : '';

  useEffect(() => {
    if (!artifactPath) {
      setFileUrl('');
      setContent('');
      setFullPath('');
      setLoading(false);
      setError(null);
      return;
    }

    let isMounted = true;
    setLoading(true);
    setError(null);

    setFileUrl('');
    setContent('');
    setFullPath('');
    setCopied(false);
    const api = window.agentApi;
    if (!api) {
      setError('Desktop file access is unavailable.');
      setLoading(false);
      return;
    }
    api.readWorkspaceFile(artifactPath, kind !== 'markdown')
      .then(async (res) => {
        if (kind === 'image' || kind === 'pdf') {
          const preview = await api.artifactPreview(res.fullPath);
          if (!isMounted) return;
          setFileUrl(preview);
          setContent('');
        } else if (kind === 'docx' || kind === 'pptx') {
          const preview = await api.artifactPreview(res.fullPath);
          if (!isMounted) return;
          setFileUrl('');
          setContent(preview);
        } else {
          if (!isMounted) return;
          setFileUrl('');
          setContent(res.content || '');
        }
        setFullPath(res.fullPath);
        setLoading(false);
      })
      .catch((err) => {
        if (!isMounted) return;
        setError(err instanceof Error ? err.message : String(err));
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
      if (copyTimer.current) clearTimeout(copyTimer.current);
      copyTimer.current = setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard error
    }
  }, [content]);

  const openExternal = useCallback(async () => {
    const target = fullPath;
    if (target && window.agentApi?.openPathExternal) {
      await window.agentApi.openPathExternal(target);
    }
  }, [fullPath, artifactPath]);

  const revealInFinder = useCallback(async () => {
    const target = fullPath;
    if (!target) return;
    if (window.agentApi?.showItemInFolder) {
      await window.agentApi.showItemInFolder(target);
    } else if (window.agentApi?.openPathExternal) {
      const parentDir = target.replace(/[/\\][^/\\]+$/, '');
      await window.agentApi.openPathExternal(parentDir);
    }
  }, [fullPath, artifactPath]);

  const pptxSlides = kind === 'pptx' ? parsePptxSlides(content) : [];

  return {
    fileName,
    fullPath,
    fileUrl,
    content,
    pptxSlides,
    loading,
    error,
    copied,
    kind,
    copyContent,
    openExternal,
    revealInFinder,
  };
}

