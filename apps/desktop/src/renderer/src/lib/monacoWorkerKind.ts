export type MonacoWorkerKind = 'json' | 'css' | 'html' | 'ts' | 'editor';

/** Which of Monaco's workers serves a language label; every other label uses the plain editor worker. */
export function workerKindFor(label: string): MonacoWorkerKind {
  if (label === 'json') return 'json';
  if (label === 'css' || label === 'scss' || label === 'less') return 'css';
  if (label === 'html' || label === 'handlebars' || label === 'razor') return 'html';
  if (label === 'typescript' || label === 'javascript') return 'ts';
  return 'editor';
}
