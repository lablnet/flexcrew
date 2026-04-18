import { useState } from 'react';
import { cn } from '@lablnet/ui';
import { ChevronDown, Loader2, Wrench } from 'lucide-react';
import { MarkdownContent } from './MarkdownContent.js';

interface ToolOutputBlockProps {
  label: string;
  content: string;
  pending?: boolean;
}

function outputLineCount(content: string): number {
  if (!content) return 0;
  return content.split(/\r?\n/).length;
}

function usesMarkdown(content: string): boolean {
  return /```/.test(content);
}

export function ToolOutputBlock({ label, content, pending }: ToolOutputBlockProps) {
  const [expanded, setExpanded] = useState(false);
  const hasContent = content.trim().length > 0;
  const expandable = hasContent && !pending;
  const lines = outputLineCount(content);

  return (
    <div className="flex gap-3 rounded-xl bg-white/[0.02] px-3 py-3">
      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/[0.04] text-[#8b8b9a]">
        <Wrench className="h-4 w-4" />
      </div>
      <div className="min-w-0 flex-1 pt-0.5">
        <p className="mb-1 text-xs font-medium text-[#8b8b9a]">AgentBuild</p>
        <div className="tool-output-block">
          <button
            type="button"
            className={cn(
              'tool-output-header',
              expandable && 'tool-output-header-expandable'
            )}
            onClick={() => expandable && setExpanded((v) => !v)}
            disabled={!expandable}
            aria-expanded={expandable ? expanded : undefined}
          >
            <span className="font-medium text-[#a5b4fc]">◆</span>
            <span className="min-w-0 flex-1 truncate text-sm text-white/70">{label}</span>
            {pending && (
              <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[#818cf8]" />
            )}
            {expandable && !expanded && (
              <span className="shrink-0 text-xs text-[#8b8b9a]">
                {lines === 1 ? '1 line' : `${lines} lines`}
              </span>
            )}
            {expandable && (
              <ChevronDown
                className={cn(
                  'h-4 w-4 shrink-0 text-[#8b8b9a] transition-transform',
                  expanded && 'rotate-180'
                )}
              />
            )}
          </button>
          {expandable && expanded && (
            <div className="tool-output-body">
              {usesMarkdown(content) ? (
                <MarkdownContent content={content} className="text-xs" />
              ) : (
                <pre className="tool-output-pre">{content}</pre>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}