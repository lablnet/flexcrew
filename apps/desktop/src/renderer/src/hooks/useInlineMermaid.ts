import { useCallback, useEffect, useState } from 'react';
import { parseMermaidError, renderMermaidSvg } from '../lib/mermaidRender.js';

export function useInlineMermaid(source: string) {
  const [mode, setMode] = useState<'preview' | 'code'>('preview');
  const [svg, setSvg] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const trimmed = source.trim();
    if (!trimmed) {
      setSvg('');
      setError('Empty Mermaid block');
      return;
    }

    void renderMermaidSvg(trimmed, 'dark', 'classic')
      .then((res) => {
        if (cancelled) return;
        setSvg(res.svg);
        setError(null);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(parseMermaidError(err).message);
      });

    return () => {
      cancelled = true;
    };
  }, [source]);

  const copySource = useCallback(async () => {
    await navigator.clipboard.writeText(source);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  }, [source]);

  return {
    mode,
    setMode,
    svg,
    error,
    copied,
    copySource,
  };
}
