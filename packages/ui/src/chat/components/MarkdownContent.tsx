import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { CodeBlock } from './CodeBlock.js';
import { cn } from '@lablnet/ui';
import { DiffBlock } from './DiffBlock.js';
import { useChatHost } from '../contexts/ChatHostContext.js';
import { parseFileChange } from '@flexcrew/client/utils/formatFileChange.js';
import { parseChatCard } from '@flexcrew/core/services/cards/chatCards.js';
import { isBareLink, pullRequestChip } from '../lib/pullRequestLinks.js';
import { PullRequestChip } from './PullRequestChip.js';
import { Children, isValidElement, type ReactNode } from 'react';

interface MarkdownContentProps {
  content: string;
  className?: string;
}

export function MarkdownContent({ content, className }: MarkdownContentProps) {
  const { renderMermaid, renderCard, pullRequestLink } = useChatHost();
  return (
    <div className={cn('chat-markdown text-sm leading-relaxed', className)}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          h1: ({ children }) => <h1 className="mb-2 mt-4 text-lg font-semibold text-white">{children}</h1>,
          h2: ({ children }) => <h2 className="mb-2 mt-3 text-base font-semibold text-white">{children}</h2>,
          h3: ({ children }) => <h3 className="mb-1 mt-2 text-sm font-semibold text-white">{children}</h3>,
          p: ({ children }) => <p className="mb-2 last:mb-0 whitespace-pre-wrap">{children}</p>,
          ul: ({ children }) => <ul className="mb-2 list-disc space-y-1 pl-5">{children}</ul>,
          ol: ({ children }) => <ol className="mb-2 list-decimal space-y-1 pl-5">{children}</ol>,
          li: ({ children }) => <li className="text-white/85 whitespace-pre-wrap">{children}</li>,
          blockquote: ({ children }) => (
            <blockquote className="my-2 border-l-2 border-primary/50 pl-3 text-white/70 italic">
              {children}
            </blockquote>
          ),
          a: ({ href, children }) => {
            const chip = pullRequestChip(href, href ? pullRequestLink?.(href) : null);
            if (chip) return <PullRequestChip chip={chip}>{isBareLink(href, textOf(children)) ? undefined : children}</PullRequestChip>;
            return (
              <a href={href} className="text-brand-lighter underline hover:text-brand-lightest" target="_blank" rel="noreferrer">
                {children}
              </a>
            );
          },
          img: ({ src, alt }) => {
            if (!src) return null;
            if (src.startsWith('data:image/') || src.startsWith('blob:')) {
              return <img src={src} alt={alt ?? ''} className="my-2 max-w-full rounded-lg border border-white/10" />;
            }
            return (
              <a
                href={src}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 rounded border border-white/10 bg-white/[0.03] px-2 py-0.5 text-xs text-brand-lighter underline hover:text-brand-lightest"
              >
                {alt ? `[Image: ${alt}]` : `[Image: ${src}]`}
              </a>
            );
          },
          table: ({ children }) => (
            <div className="my-3 overflow-x-auto rounded-lg ring-1 ring-white/10">
              <table className="min-w-full text-left text-xs">{children}</table>
            </div>
          ),
          th: ({ children }) => (
            <th className="border-b border-white/10 bg-white/[0.04] px-3 py-2 font-medium text-white">{children}</th>
          ),
          td: ({ children }) => (
            <td className="border-b border-white/[0.05] px-3 py-2 text-white/80">{children}</td>
          ),
          hr: () => <hr className="my-4 border-white/10" />,
          details: ({ children }) => (
            <details className="my-2 rounded-xl border border-white/10 bg-white/[0.02] p-3 text-xs transition open:bg-white/[0.04]">
              {children}
            </details>
          ),
          summary: ({ children }) => (
            <summary className="cursor-pointer font-medium text-brand-light outline-none hover:text-brand-lighter">
              {children}
            </summary>
          ),
          code: ({ className: codeClass, children }) => {
            const text = String(children).replace(/\n$/, '');
            const lang = /language-([\w-]+)/.exec(codeClass || '')?.[1];

            if (lang === 'mermaid' && renderMermaid) {
              return <>{renderMermaid(text)}</>;
            }

            const card = renderCard ? parseChatCard(lang, text) : null;
            const drawn = card ? renderCard!(card) : null;
            if (drawn) return <>{drawn}</>;

            if (lang === 'diff') {
              const parsed = parseFileChange(`\`\`\`diff\n${text}\n\`\`\``);
              return (
                <DiffBlock
                  filePath={parsed.filePath}
                  action={parsed.action}
                  diffBody={parsed.diffBody}
                />
              );
            }

            // Fenced blocks arrive with a language or span several lines; single-line code is inline.
            if (lang || text.includes('\n')) {
              return <CodeBlock code={text} language={lang ?? 'text'} />;
            }

            return (
              <code className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[0.85em] text-brand-lightest">
                {children}
              </code>
            );
          },
          pre: ({ children }) => <div className="my-2">{children}</div>,
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}

/** The plain text of a link's children (to tell an autolink from a link with its own words). */
function textOf(children: ReactNode): string {
  return Children.toArray(children).map(child => (typeof child === 'string' || typeof child === 'number' ? String(child) : isValidElement<{ children?: ReactNode }>(child) ? textOf(child.props.children) : '')).join('');
}
