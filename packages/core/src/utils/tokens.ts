import { getEncoding } from 'js-tiktoken';

let cl100kEncoder: any = null;
let o200kEncoder: any = null;

// Load encoders
try {
  cl100kEncoder = getEncoding('cl100k_base');
} catch (e) {
  // Ignore
}
try {
  // js-tiktoken might support o200k_base in newer versions
  o200kEncoder = getEncoding('o200k_base');
} catch (e) {
  // Ignore
}


/**
 * Estimate tokens for text.
 * 
 * @param text Text to estimate
 * @param modelHint Model hint
 * 
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 * @returns Token estimate
 */
export function estimateTokens(text: string | null | undefined, modelHint?: string): number {
  if (!text) {
    return 0;
  }

  const textStr = String(text);
  const hint = modelHint?.toLowerCase() || '';

  // Try tiktoken first
  try {
    if (hint.includes('gpt-4o') && o200kEncoder) {
      return o200kEncoder.encode(textStr).length;
    }
    if (cl100kEncoder && (hint.includes('gpt') || hint.includes('openai') || hint.includes('claude'))) {
      return cl100kEncoder.encode(textStr).length;
    }
  } catch (e) {
    // fallback
  }

  // Fallback heuristic: ~3.8-4.2 characters per token for typical code/English text
  const chars = textStr.length;
  // Count words matching \b\w+\b
  const wordMatches = textStr.match(/\b\w+\b/g);
  const words = wordMatches ? wordMatches.length : 0;
  return Math.max(1, Math.floor((chars / 3.8) + (words * 0.2)));
}
