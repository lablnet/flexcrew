import { useState, useEffect } from 'react';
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
  const isError =
    /^\[ERROR\]/i.test(content) ||
    /Exit:\s*[1-9]/i.test(content) ||
    /\[FAIL\]/i.test(content) ||
    /command not found/i.test(content) ||
    /No such file or directory/i.test(content) ||
    /\[DENIED BY USER\]/i.test(content);
  const isSuccess = !pending && content.trim().length > 0 && !isError;
  const [userToggled, setUserToggled] = useState(false);
  const [expanded, setExpanded] = useState(isError);

  useEffect(() => {
    if (!userToggled && isError) {
      setExpanded(true);
    }
  }, [isError, userToggled]);
  const hasContent = content.trim().length > 0;
  const lines = outputLineCount(content);

  return (
    <div className={cn('flex gap-3 rounded-xl', compact ? 'px-1' : 'bg-white/[0.02] px-3 py-3')}>
      {!compact && (
        <div
          className={cn(
            'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-subtle',
            isError ? 'bg-red-500/10 text-red-400' : isSuccess ? 'bg-emerald-500/10 text-emerald-400' : 'bg-white/[0.04]'
          )}
        >
          <Wrench className="h-4 w-4" />
        </div>
      )}
      <div className="min-w-0 flex-1 pt-0.5">
        {!compact && <p className="mb-1 text-xs font-medium text-subtle">FlexCrew</p>}
        <div className="tool-output-block">
          <button
            type="button"
            className="tool-output-header tool-output-header-expandable cursor-pointer select-none"
            onClick={() => {
              setUserToggled(true);
              setExpanded((v) => !v);
            }}
            aria-expanded={expanded}
            title={label}
          >
            {pending ? (
              <span className="font-medium text-brand-lighter animate-pulse">◆</span>
            ) : isError ? (
              <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded bg-red-500/20 text-2xs font-bold text-red-400">
                ✕
              </span>
            ) : isSuccess ? (
              <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded bg-emerald-500/20 text-2xs font-bold text-emerald-400">
                ✓
              </span>
            ) : (
              <span className="font-medium text-brand-lighter">◆</span>
            )}
            <span className="min-w-0 flex-1 truncate text-sm text-white/70">{label}</span>
            {pending && (
              <div className="flex items-center gap-1.5 text-2xs text-brand-light">
                <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
                <span className="hidden sm:inline">running...</span>
              </div>
            )}
            {!pending && isError && (
              <span className="shrink-0 rounded bg-red-500/10 px-1.5 py-0.5 text-2xs font-semibold text-red-400 ring-1 ring-red-500/20">
                FAILED
              </span>
            )}
            {!pending && isSuccess && (
              <span className="shrink-0 rounded bg-emerald-500/10 px-1.5 py-0.5 text-2xs font-semibold text-emerald-400 ring-1 ring-emerald-500/20">
                {lines === 1 ? '1 line' : `${lines} lines`}
              </span>
            )}
            <ChevronDown
              className={cn(
                'h-4 w-4 shrink-0 text-subtle transition-transform',
                expanded && 'rotate-180'
              )}
            />
          </button>
          {expanded && (
            <div className="tool-output-body">
              {hasContent ? (
                usesMarkdown(content) ? (
                  <MarkdownContent content={content} className="text-xs" />
                ) : (
                  <pre className={cn("tool-output-pre", isError && "text-red-300 bg-red-950/20 border-red-900/40")}>
                    {content}
                  </pre>
                )
              ) : pending ? (
                <div className="flex items-center gap-2 py-2 text-xs text-subtle">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-brand-light" />
                  <span>Processing {label}... Live status will update here.</span>
                </div>
              ) : (
                <p className="text-xs text-subtle italic">Completed without additional output.</p>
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
