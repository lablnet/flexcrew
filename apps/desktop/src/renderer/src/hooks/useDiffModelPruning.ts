import { useEffect } from 'react';
import { useMonaco } from '@monaco-editor/react';
import { pruneModels } from '../lib/monacoModels.js';

/** How long after a file or turn changes the old models are dropped (the editor has let go of them by then). */
const PRUNE_DELAY_MS = 600;

/**
 * Keep only the diff models of what is shown; see `pruneModels`. Only the instance that is on screen
 * (`enabled`) prunes: the same pane is also mounted closed (a dialog while the dock shows it), and that
 * one would otherwise drop the models the visible one is using.
 */
export function useDiffModelPruning(enabled: boolean, keep: readonly string[], prefixes: readonly string[]): void {
  const monaco = useMonaco();
  // A JSON key, so a path that contains the separator cannot be confused with two paths.
  const keepKey = JSON.stringify(keep);
  const prefixKey = JSON.stringify(prefixes);
  useEffect(() => {
    if (!monaco || !enabled) return;
    const timer = window.setTimeout(() => { pruneModels(monaco.editor.getModels(), JSON.parse(keepKey) as string[], JSON.parse(prefixKey) as string[]); }, PRUNE_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [monaco, enabled, keepKey, prefixKey]);
}
