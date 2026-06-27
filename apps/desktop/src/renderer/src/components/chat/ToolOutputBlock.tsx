import { useToolOutput } from '../../hooks/useToolOutput.js';
import { cn } from '@lablnet/ui';
import { Check, ChevronDown, Loader2, X } from 'lucide-react';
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

export function ToolOutputBlock({ label, content, pending, attachments, compact = false }: ToolOutputBlockProps) {
  const { isError, isSuccess, hasContent, expanded, lines, markdown, toggle } = useToolOutput(content, pending);

  return (
    <div className={cn('py-0.5', compact && 'px-1')}>
      <button
        type="button"
        onClick={toggle}
        aria-expanded={expanded}
        title={label}
        className="group flex max-w-full cursor-pointer select-none items-center gap-2 rounded-md border-0 bg-transparent px-1 py-1 text-left text-[13px] text-subtle transition hover:text-white"
      >
        {pending ? (
          <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-brand-light" />
        ) : isError ? (
          <X className="h-3.5 w-3.5 shrink-0 text-red-400" />
        ) : isSuccess ? (
          <Check className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
        ) : (
          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-subtle-dim" />
        )}
        <span className="min-w-0 truncate">{label}</span>
        {!pending && isError && <span className="shrink-0 text-2xs font-medium text-red-400">failed</span>}
        {!pending && isSuccess && <span className="shrink-0 text-2xs text-subtle-dim">{lines === 1 ? '1 line' : `${lines} lines`}</span>}
        <ChevronDown className={cn('h-3.5 w-3.5 shrink-0 opacity-0 transition group-hover:opacity-100', expanded && 'rotate-180 opacity-100')} />
      </button>
      {expanded && (
        <div className="tool-output-block mt-1">
          <div className="tool-output-body !border-t-0">
            {hasContent ? (
              markdown ? (
                <MarkdownContent content={content} className="text-xs" />
              ) : (
                <pre className={cn('tool-output-pre', isError && 'text-red-300')}>{content}</pre>
              )
            ) : pending ? (
              <div className="flex items-center gap-2 py-2 text-xs text-subtle">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-brand-light" />
                <span>Processing {label}... Live status will update here.</span>
              </div>
            ) : (
              <p className="m-0 text-xs italic text-subtle">Completed without additional output.</p>
            )}
          </div>
        </div>
      )}
      {attachments?.length ? (
        <div className="mt-2">
          <MessageAttachments attachments={attachments} />
        </div>
      ) : null}
    </div>
  );
}
