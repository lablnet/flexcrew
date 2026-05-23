import { useState } from 'react';
import { cn } from '@lablnet/ui';
import { ChevronDown, Loader2, Wrench } from 'lucide-react';
import { MarkdownContent } from './MarkdownContent.js';
import { MessageAttachments } from './attachments/MessageAttachments.js';
import type { MessageAttachment } from '../../../../shared/types.js';

interface ToolOutputBlockProps {
  label: string;
  content: string;
  pending?: boolean;
  attachments?: MessageAttachment[];
  compact?: boolean;
}

function outputLineCount(content: string): number {
  if (!content) return 0;
  return content.split(/\r?\n/).length;
}

function usesMarkdown(content: string): boolean {
  return /```/.test(content);
}

export function ToolOutputBlock({ label, content, pending, attachments, compact = false }: ToolOutputBlockProps) {
  const [expanded, setExpanded] = useState(false);
  const hasContent = content.trim().length > 0;
  const expandable = hasContent && !pending;
  const lines = outputLineCount(content);

  return (
    <div className={cn('flex gap-3 rounded-xl', compact ? 'px-1' : 'bg-white/[0.02] px-3 py-3')}>
      {!compact && <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/[0.04] text-subtle">
        <Wrench className="h-4 w-4" />
      </div>}
      <div className="min-w-0 flex-1 pt-0.5">
        {!compact && <p className="mb-1 text-xs font-medium text-subtle">FlexCrew</p>}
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
            title={label}
          >
            <span className="font-medium text-brand-lighter">◆</span>
            <span className="min-w-0 flex-1 truncate text-sm text-white/70">{label}</span>
            {pending && (
              <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-brand-light" />
            )}
            {expandable && !expanded && (
              <span className="shrink-0 text-xs text-subtle">
                {lines === 1 ? '1 line' : `${lines} lines`}
              </span>
            )}
            {expandable && (
              <ChevronDown
                className={cn(
                  'h-4 w-4 shrink-0 text-subtle transition-transform',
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
          {attachments?.length ? (
            <div className="mt-2">
              <MessageAttachments attachments={attachments} />
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
