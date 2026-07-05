import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter';
import { oneDark, oneLight } from 'react-syntax-highlighter/dist/esm/styles/prism';
import { Check, Copy, Loader2, Play, WrapText } from 'lucide-react';
import { cn } from '@lablnet/ui';
import { useTheme } from '../../hooks/useTheme.js';
import { useDisclosure } from '../hooks/useDisclosure.js';
import { useCopyToClipboard } from '../hooks/useCopyToClipboard.js';
import { useRunCommand } from '../hooks/useRunCommand.js';
import { runButtonLabel } from '../lib/runCommand.js';

const headerButton = 'inline-flex cursor-pointer items-center gap-1 rounded-md border-0 bg-transparent px-1.5 py-1 text-2xs text-subtle transition hover:bg-white/[0.08] hover:text-white';

/**
 * Fenced code: language label, wrap toggle and copy button above syntax-highlighted code. A
 * single-line shell block also gets Run when the host can run commands; it runs only on a click.
 */
export function CodeBlock({ code, language }: { code: string; language: string }) {
  const { resolvedMode } = useTheme();
  const wrap = useDisclosure(true);
  const { copied, copy } = useCopyToClipboard();
  const runner = useRunCommand(language, code);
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
          {runner.command && (
            <button type="button" onClick={() => void runner.run()} disabled={runner.state.phase === 'starting'}
              aria-label="Run command in terminal" title="Run this command in the terminal" className={cn(headerButton, 'disabled:cursor-default disabled:opacity-70')}>
              {runner.state.phase === 'starting' ? <Loader2 className="h-3 w-3 animate-spin" />
                : runner.state.phase === 'started' ? <Check className="h-3 w-3 text-emerald-400" />
                  : <Play className="h-3 w-3" />}
              {runButtonLabel(runner.state)}
            </button>
          )}
        </div>
      </div>
      {runner.state.phase === 'failed' && (
        <p role="alert" className="border-b border-white/[0.06] px-3 py-1.5 text-2xs text-amber-300">
          {runner.state.message} You can still copy the command.
        </p>
      )}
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
