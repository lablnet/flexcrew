/**
 * DOM Pruning and structural skeleton generator.
 *
 * Removes scripts, styles, SVGs, iframes, and layout boilerplate,
 * and collapses repetitive sibling nodes to convert a 50,000-token HTML page
 * into a tiny ~1,500 token structural skeleton for LLM template synthesis.
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */

export interface PruneOptions {
  maxSampleSiblings?: number; // Keep first N duplicate items (default: 2)
  targetSelector?: string; // Scope to a specific container (e.g. main, article)
}

/**
 * Clean and prune an HTML string to its core semantic skeleton.
 */
export function pruneHtmlToSkeleton(rawHtml: string, options: PruneOptions = {}): string {
  const maxSiblings = options.maxSampleSiblings ?? 2;

  if (!rawHtml || typeof rawHtml !== 'string') return '';

  let html = rawHtml;

  // 1. Strip script, style, noscript, iframe, svg, canvas, audio, video tags & contents
  html = html.replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '');
  html = html.replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, '');
  html = html.replace(/<noscript\b[^<]*(?:(?!<\/noscript>)<[^<]*)*<\/noscript>/gi, '');
  html = html.replace(/<iframe\b[^<]*(?:(?!<\/iframe>)<[^<]*)*<\/iframe>/gi, '');
  html = html.replace(/<svg\b[^<]*(?:(?!<\/svg>)<[^<]*)*<\/svg>/gi, '');
  html = html.replace(/<canvas\b[^<]*(?:(?!<\/canvas>)<[^<]*)*<\/canvas>/gi, '');

  // 2. Strip HTML comments
  html = html.replace(/<!--[\s\S]*?-->/g, '');

  // 3. Strip noisy layout tags (footer, nav, header, aside)
  html = html.replace(/<footer\b[^<]*(?:(?!<\/footer>)<[^<]*)*<\/footer>/gi, '');
  html = html.replace(/<nav\b[^<]*(?:(?!<\/nav>)<[^<]*)*<\/nav>/gi, '');
  html = html.replace(/<header\b[^<]*(?:(?!<\/header>)<[^<]*)*<\/header>/gi, '');
  html = html.replace(/<aside\b[^<]*(?:(?!<\/aside>)<[^<]*)*<\/aside>/gi, '');

  // 4. Strip verbose inline attributes except class, id, href, src, role
  html = html.replace(
    /\s(style|data-[\w-]+|aria-[\w-]+|tabindex|target|rel|width|height|loading|decoding|crossorigin)=["'][^"']*["']/gi,
    ''
  );

  // 5. Clean up multiple whitespaces and empty lines
  html = html
    .replace(/[ \t]+/g, ' ')
    .replace(/(\r?\n\s*)+/g, '\n')
    .trim();

  // 6. Sibling collapsing: match repetitive patterns (e.g. 10 identical list items or cards)
  const repeatingItemRegex = /<(li|div|article|tr)\b[^>]*>[\s\S]*?<\/\1>/gi;
  const matches = html.match(repeatingItemRegex);
  if (matches && matches.length > maxSiblings) {
    const sampled = matches.slice(0, maxSiblings).join('\n');
    const remainingCount = matches.length - maxSiblings;
    // Replace the trailing matches with the collapse comment
    const trailingPattern = matches.slice(maxSiblings).join('');
    if (html.includes(trailingPattern)) {
      html = html.replace(
        trailingPattern,
        `\n<!-- ... [${remainingCount} more matching items collapsed for brevity] ... -->\n`
      );
    } else {
      // Or replace from the first match point
      const allJoined = matches.join('');
      if (html.includes(allJoined)) {
        html = html.replace(
          allJoined,
          `${sampled}\n<!-- ... [${remainingCount} more matching items collapsed for brevity] ... -->`
        );
      }
    }
  }

  // 7. Cap max length to 15,000 chars (~3,000 tokens) to guarantee low LLM cost
  if (html.length > 15000) {
    html = html.slice(0, 15000) + '\n<!-- ... [remaining content truncated] ... -->';
  }

  return html;
}

/**
 * Convert HTML content to clean, human-readable Markdown for one-time extraction lookups.
 */
export function htmlToCleanMarkdown(rawHtml: string): string {
  const pruned = pruneHtmlToSkeleton(rawHtml);

  // Convert basic HTML structures to Markdown
  return pruned
    .replace(/<h1[^>]*>(.*?)<\/h1>/gi, '# $1\n\n')
    .replace(/<h2[^>]*>(.*?)<\/h2>/gi, '## $1\n\n')
    .replace(/<h3[^>]*>(.*?)<\/h3>/gi, '### $1\n\n')
    .replace(/<h4[^>]*>(.*?)<\/h4>/gi, '#### $1\n\n')
    .replace(/<a\b[^>]*href=["']([^"']*)["'][^>]*>(.*?)<\/a>/gi, '[$2]($1)')
    .replace(/<li[^>]*>(.*?)<\/li>/gi, '- $1\n')
    .replace(/<(?:p|div|tr)[^>]*>(.*?)<\/(?:p|div|tr)>/gi, '$1\n')
    .replace(/<[^>]+>/g, '') // Strip remaining tags
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/(\n\s*){3,}/g, '\n\n')
    .trim();
}
