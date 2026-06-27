import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter';
import { oneDark, oneLight } from 'react-syntax-highlighter/dist/esm/styles/prism';
import { Check, Copy, WrapText } from 'lucide-react';
import { cn } from '@lablnet/ui';
import { useTheme } from '../../hooks/useTheme.js';
import { useDisclosure } from '../../hooks/useDisclosure.js';
import { useCopyToClipboard } from '../../hooks/useCopyToClipboard.js';

const headerButton = 'inline-flex cursor-pointer items-center gap-1 rounded-md border-0 bg-transparent px-1.5 py-1 text-2xs text-subtle transition hover:bg-white/[0.08] hover:text-white';

/** Fenced code: language label, wrap toggle and copy button above syntax-highlighted code. */
export function CodeBlock({ code, language }: { code: string; language: string }) {
  const { resolvedMode } = useTheme();
  const wrap = useDisclosure(true);
  const { copied, copy } = useCopyToClipboard();
  return (
    <div className="my-3 overflow-hidden rounded-xl border border-white/[0.08] bg-surface-code">
      <div className="flex items-center justify-between border-b border-white/[0.06] px-3 py-1">
        <span className="font-mono text-2xs text-subtle">{language === 'text' ? 'plain text' : language}</span>
        <div className="flex items-center gap-1">
          <button type="button" onClick={wrap.toggle} aria-pressed={wrap.open} title="Toggle line wrapping" className={cn(headerButton, wrap.open && 'text-white')}>
            <WrapText className="h-3 w-3" />Wrap
          </button>
          <button type="button" onClick={() => void copy(code)} aria-label="Copy code" className={headerButton}>
            {copied ? <><Check className="h-3 w-3 text-emerald-400" />Copied</> : <><Copy className="h-3 w-3" />Copy</>}
          </button>
        </div>
      </div>
      <SyntaxHighlighter
        style={resolvedMode === 'dark' ? oneDark : oneLight}
        language={language}
        PreTag="div"
        wrapLongLines={wrap.open}
        customStyle={{ margin: 0, borderRadius: 0, background: 'transparent', fontSize: 'var(--code-font-size, 12px)', fontFamily: 'var(--code-font, ui-monospace, SFMono-Regular, Menlo, monospace)' }}
        codeTagProps={{ style: { fontFamily: 'inherit' } }}
      >
        {code}
      </SyntaxHighlighter>
    </div>
  );
}
