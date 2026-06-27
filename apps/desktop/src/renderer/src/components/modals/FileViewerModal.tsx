import { useTheme } from '../../hooks/useTheme.js';
import { useEffect, useState } from 'react';
import Editor, { loader } from '@monaco-editor/react';
import * as monaco from 'monaco-editor';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@lablnet/ui';
import { ExternalLink, X, Copy, Check, FileCode } from 'lucide-react';

// Configure monaco to use the local bundled instance instead of requesting remote CDN
loader.config({ monaco });

interface FileViewerModalProps {
  filePath: string | null;
  onClose: () => void;
}

function detectLanguage(filePath: string): string {
  const ext = filePath.split('.').pop()?.toLowerCase();
  switch (ext) {
    case 'ts':
    case 'mts':
    case 'cts':
      return 'typescript';
    case 'tsx':
      return 'typescript';
    case 'js':
    case 'mjs':
    case 'cjs':
    case 'jsx':
      return 'javascript';
    case 'html':
    case 'htm':
      return 'html';
    case 'css':
      return 'css';
    case 'json':
      return 'json';
    case 'md':
    case 'markdown':
      return 'markdown';
    case 'py':
      return 'python';
    case 'sh':
    case 'bash':
    case 'zsh':
      return 'shell';
    case 'yml':
    case 'yaml':
      return 'yaml';
    case 'rs':
      return 'rust';
    case 'go':
      return 'go';
    case 'sql':
      return 'sql';
    case 'xml':
    case 'svg':
      return 'xml';
    default:
      return 'plaintext';
  }
}

export function FileViewerModal({ filePath, onClose }: FileViewerModalProps) {
  const { resolvedMode } = useTheme();
  const [content, setContent] = useState<string>('');
  const [fullPath, setFullPath] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<boolean>(false);

  useEffect(() => {
    if (!filePath) {
      setContent('');
      setFullPath('');
      setError(null);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);

    void window.agentApi
      .readWorkspaceFile(filePath)
      .then((res) => {
        if (cancelled) return;
        setContent(res.content);
        setFullPath(res.fullPath);
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        const msg = err instanceof Error ? err.message : String(err);
        setError(msg.replace(/^Error invoking remote method '[^']+': (?:Error: )?/, ''));
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [filePath]);

  const copyContent = async () => {
    if (!content) return;
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {}
  };

  const openInExternal = () => {
    const target = fullPath || filePath;
    if (target) {
      void window.agentApi.openPathExternal(target);
    }
  };

  if (!filePath) return null;

  const fileName = filePath.split(/[/\\]/).pop() || filePath;
  const language = detectLanguage(filePath);

  return (
    <Dialog open={!!filePath} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="!max-w-5xl w-[94vw] h-[86vh] !p-0 overflow-hidden flex flex-col gap-0 bg-surface-sidebar border-white/10 text-white shadow-2xl [&>button[aria-label=Close]]:hidden [&>button:last-child]:hidden">
        {/* Header */}
        <div className="flex h-14 shrink-0 items-center justify-between border-b border-white/[0.08] bg-surface-elevated px-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="grid size-8 shrink-0 place-items-center rounded-lg bg-indigo-500/15 text-indigo-300">
              <FileCode size={18} />
            </div>
            <div className="min-w-0 flex-1">
              <DialogTitle className="m-0 truncate text-sm font-semibold text-white">
                {fileName}
              </DialogTitle>
              <DialogDescription className="m-0 mt-0.5 truncate text-[11px] text-subtle font-mono">
                {fullPath || filePath}
              </DialogDescription>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={copyContent}
              disabled={loading || !!error}
              title="Copy file contents"
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 text-xs text-subtle transition hover:bg-white/[0.08] hover:text-white disabled:opacity-40 cursor-pointer"
            >
              {copied ? <Check size={13} className="text-emerald-400" /> : <Copy size={13} />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>

            <button
              type="button"
              onClick={openInExternal}
              disabled={loading}
              title="Open with system default editor"
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 text-xs text-subtle transition hover:bg-white/[0.08] hover:text-white disabled:opacity-40 cursor-pointer"
            >
              <ExternalLink size={13} />
              <span>Open in Editor</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close viewer"
              title="Close viewer (Esc)"
              className="grid size-8 place-items-center rounded-lg text-subtle hover:bg-white/[0.08] hover:text-white transition cursor-pointer"
            >
              <X size={17} />
            </button>
          </div>
        </div>

        {/* Monaco Editor body */}
        <div className="relative min-h-0 flex-1 bg-surface-code">
          {loading && (
            <div className="absolute inset-0 z-10 flex items-center justify-center bg-surface-sidebar/80 backdrop-blur-xs">
              <span className="text-xs text-subtle">Loading file…</span>
            </div>
          )}
          {error && (
            <div className="absolute inset-0 z-10 flex flex-col items-center justify-center p-6 text-center">
              <p className="text-sm text-red-400 font-medium mb-1">Failed to read file</p>
              <p className="text-xs text-subtle font-mono max-w-lg">{error}</p>
            </div>
          )}
          {!error && (
            <Editor
              height="100%"
              theme={resolvedMode === 'dark' ? 'vs-dark' : 'light'}
              language={language}
              value={content}
              options={{
                readOnly: true,
                domReadOnly: true,
                fontSize: 13,
                fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
                minimap: { enabled: true, maxColumn: 80 },
                scrollBeyondLastLine: false,
                wordWrap: 'off',
                automaticLayout: true,
                lineNumbers: 'on',
                renderWhitespace: 'selection',
                scrollbar: {
                  verticalScrollbarSize: 9,
                  horizontalScrollbarSize: 9,
                },
              }}
            />
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

