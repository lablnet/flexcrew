/** The part of a Monaco text model that pruning needs (the real `ITextModel` satisfies it). */
export interface PrunableModel {
  uri: { path: string };
  dispose(): void;
}

/**
 * Dispose the diff models of files that are no longer shown. A diff editor keeps its models alive on
 * purpose (disposing them first makes Monaco throw), and every file or turn opened would otherwise
 * leave two models behind for the life of the app. Only models under `prefixes` are touched; the
 * ones in `keep` (paths relative to the prefix folder, e.g. `changes-after/src/a.ts`) stay.
 */
export function pruneModels(models: readonly PrunableModel[], keep: readonly string[], prefixes: readonly string[]): number {
  let disposed = 0;
  for (const model of models) {
    const path = model.uri.path.replace(/^\//, '');
    if (!prefixes.some(prefix => path.startsWith(prefix)) || keep.includes(path)) continue;
    try {
      model.dispose();
      disposed += 1;
    } catch {
      // Already gone or still in use by a widget that is closing: the next pass tries again.
    }
  }
  return disposed;
}
