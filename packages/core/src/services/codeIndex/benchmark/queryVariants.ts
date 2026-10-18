import { subwords } from '../search/terms.js';

/**
 * The ways people ask for a symbol they know the name of. Every variant is derived from the
 * name alone, so a test or benchmark needs no second source of truth.
 *
 * - exact, lowercase: the name as written, or typed without caring about case
 * - words: the name as separate words (`parseConfigFile` -> `parse config file`)
 * - other style: camelCase asked as snake_case and the other way round
 * - prefix, inside: a piece of the name
 * - typo: one letter swapped; reported but never gated, because a hit is a bonus, not a promise
 */
export type QueryVariant = 'exact' | 'lowercase' | 'words' | 'other style' | 'prefix' | 'inside' | 'typo';

export const QUERY_VARIANTS: readonly QueryVariant[] = ['exact', 'lowercase', 'words', 'other style', 'prefix', 'inside', 'typo'];

/** Swap two neighbouring letters in the middle of the name; undefined when the name is too short to tell. */
function typoOf(name: string): string | undefined {
  if (name.length < 6) return undefined;
  const at = Math.floor(name.length / 2);
  if (name[at] === name[at + 1]) return undefined;
  return name.slice(0, at) + name[at + 1] + name[at] + name.slice(at + 2);
}

/** What to type for `name` in each variant; a variant that makes no sense for this name is left out. */
export function askedVariants(name: string): Partial<Record<QueryVariant, string>> {
  const words = subwords(name);
  const hasUpper = /[A-Z]/.test(name);
  const variants: Partial<Record<QueryVariant, string>> = { exact: name, lowercase: name.toLowerCase() };
  if (words.length > 1) variants.words = words.join(' ');
  if (hasUpper && words.length > 1) variants['other style'] = words.join('_');
  else if (name.includes('_') && words.length > 1) variants['other style'] = words.map((word, i) => (i ? word[0]!.toUpperCase() + word.slice(1) : word)).join('');
  if (name.length >= 6) variants.prefix = name.slice(0, Math.ceil(name.length * 0.6));
  if (name.length >= 8) variants.inside = name.slice(Math.floor(name.length / 4), name.length - Math.floor(name.length / 4));
  const typo = typoOf(name);
  if (typo) variants.typo = typo;
  return variants;
}

/**
 * A name that is in no project: made of letters the generator never uses together. Asking for it
 * must return nothing relevant, which measures false positives.
 */
export function absentNames(count: number, seed = 7): string[] {
  const syllables = ['zq', 'xv', 'qj', 'vk', 'wz', 'jx'];
  const names: string[] = [];
  for (let i = 0; i < count; i++) {
    let state = (seed * 2654435761 + i * 40503) >>> 0;
    let name = 'Qzx';
    for (let part = 0; part < 4; part++) { state = (Math.imul(state, 1103515245) + 12345) >>> 0; name += syllables[state % syllables.length]; }
    names.push(name + i);
  }
  return names;
}
