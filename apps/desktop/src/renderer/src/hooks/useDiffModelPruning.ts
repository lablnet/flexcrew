import { useEffect } from 'react';
import { useMonaco } from '@monaco-editor/react';
import { pruneModels } from '../lib/monacoModels.js';

/** How long after a file or turn changes the old models are dropped (the editor has let go of them by then). */
const PRUNE_DELAY_MS = 600;

/** Keep only the diff models of what is shown; see `pruneModels`. */
export function useDiffModelPruning(keep: readonly string[], prefixes: readonly string[]): void {
  const monaco = useMonaco();
  const keepKey = keep.join('|');
  const prefixKey = prefixes.join('|');
  useEffect(() => {
    if (!monaco) return;
    const timer = window.setTimeout(() => { pruneModels(monaco.editor.getModels(), keepKey ? keepKey.split('|') : [], prefixKey.split('|')); }, PRUNE_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [monaco, keepKey, prefixKey]);
}
