import { Check, Code2, Copy, Eye } from 'lucide-react';
import { useInlineMermaid } from '../../hooks/useInlineMermaid.js';
import { MermaidSvg } from './MermaidSvg.js';

interface InlineMermaidBlockProps {
  source: string;
}

export function InlineMermaidBlock({ source }: InlineMermaidBlockProps) {
  const { mode, setMode, svg, error, copied, copySource } = useInlineMermaid(source);

  return (
    <div className="my-3 overflow-hidden rounded-xl border border-white/[0.08] bg-surface-code">
      <div className="flex items-center justify-between gap-2 border-b border-white/[0.06] bg-white/[0.02] px-3 py-1.5">
        <span className="text-2xs font-medium text-indigo-300">Mermaid Diagram</span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setMode('preview')}
            className={`flex items-center gap-1 rounded-md px-2 py-0.5 text-3xs font-medium border-0 cursor-pointer transition ${
              mode === 'preview' ? 'bg-indigo-500/25 text-indigo-200' : 'bg-transparent text-subtle hover:text-white'
            }`}
          >
            <Eye className="h-3 w-3" />
            Preview
          </button>
          <button
            type="button"
            onClick={() => setMode('code')}
            className={`flex items-center gap-1 rounded-md px-2 py-0.5 text-3xs font-medium border-0 cursor-pointer transition ${
              mode === 'code' ? 'bg-indigo-500/25 text-indigo-200' : 'bg-transparent text-subtle hover:text-white'
            }`}
          >
            <Code2 className="h-3 w-3" />
            Code
          </button>
          <button
            type="button"
            onClick={() => void copySource()}
            title="Copy Mermaid source"
            className="flex items-center gap-1 rounded-md px-2 py-0.5 text-3xs text-subtle hover:text-white bg-transparent border-0 cursor-pointer"
          >
            {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
          </button>
        </div>
      </div>

      {mode === 'preview' && svg && !error ? (
        <MermaidSvg
          svg={svg}
          className="overflow-x-auto p-4 flex justify-center [&_svg]:max-w-full [&_svg]:h-auto"
        />
      ) : (
        <div className="p-3">
          {error && mode === 'preview' && (
            <p className="mb-2 text-2xs text-amber-300">Could not preview Mermaid: {error}</p>
          )}
          <pre className="m-0 overflow-x-auto font-mono text-xs leading-relaxed text-white/85 whitespace-pre">
            {source}
          </pre>
        </div>
      )}
    </div>
  );
}
