import { DiffEditor } from '@monaco-editor/react';
import { useEditorLayout } from '../../hooks/useEditorLayout.js';
import { guardDispose } from '../../lib/safeDispose.js';

interface MonacoDiffViewProps {
  /** A new editor per key: reusing one while its models change throws "TextModel got disposed". */
  editorKey: string;
  dark: boolean;
  language: string;
  original: string;
  modified: string;
  originalModelPath: string;
  modifiedModelPath: string;
  /** Called with the editor once it is mounted (already guarded against throwing while it closes). */
  onEditor?: (editor: Parameters<NonNullable<React.ComponentProps<typeof DiffEditor>['onMount']>>[0]) => void;
  fontSize?: number;
}

/** A read-only, side-by-side diff. The one place the diff editor is set up, so Changes and Timeline cannot drift. Markup only. */
export function MonacoDiffView({ editorKey, dark, language, original, modified, originalModelPath, modifiedModelPath, onEditor, fontSize }: MonacoDiffViewProps) {
  const layout = useEditorLayout();
  return (
    <div ref={layout.container} className="h-full min-h-0 w-full">
    <DiffEditor
      key={editorKey}
      // The wrapper disposes the models before the widget lets go of them, which throws; the models are small and keyed by path
      // (and `useDiffModelPruning` drops the ones no longer shown).
      keepCurrentOriginalModel
      keepCurrentModifiedModel
      height="100%"
      theme={dark ? 'vs-dark' : 'light'}
      language={language}
      original={original}
      modified={modified}
      originalModelPath={originalModelPath}
      modifiedModelPath={modifiedModelPath}
      onMount={editor => { guardDispose(editor); layout.onMount(editor); onEditor?.(editor); }}
      options={{ readOnly: true, originalEditable: false, renderSideBySide: true, ...(fontSize ? { fontSize } : {}), minimap: { enabled: false }, scrollBeyondLastLine: false, automaticLayout: true }}
    />
    </div>
  );
}
