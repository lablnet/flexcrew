import { useEffect, useRef } from 'react';
import Editor from '@monaco-editor/react';
import type * as monaco from 'monaco-editor';
import { Code2, AlertTriangle } from 'lucide-react';
import type { DiagramValidationIssue } from '@flexcrew/core/services/diagram/mermaidValidator.js';
import type { DiagramType } from '@flexcrew/core/types/diagram.js';
import type { MermaidRenderErrorInfo } from '../../lib/mermaidRender.js';
import {
  applyMermaidEditorMarkers,
  ensureMermaidMonacoLanguage,
} from '../../lib/mermaidMonaco.js';

interface DiagramCodeEditorProps {
  source: string;
  diagramType: DiagramType;
  validationIssues: DiagramValidationIssue[];
  renderError: MermaidRenderErrorInfo | null;
  focusLine: number | null;
  onChange: (value: string) => void;
}

export function DiagramCodeEditor({
  source,
  diagramType,
  validationIssues,
  renderError,
  focusLine,
  onChange,
}: DiagramCodeEditorProps) {
  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);
  const lineCount = source ? source.split(/\r?\n/).length : 0;
  const errorCount = validationIssues.filter((i) => i.severity === 'error').length + (renderError ? 1 : 0);

  useEffect(() => {
    ensureMermaidMonacoLanguage();
  }, []);

  useEffect(() => {
    if (!editorRef.current) return;
    applyMermaidEditorMarkers(editorRef.current, validationIssues, renderError);
  }, [validationIssues, renderError, source]);

  useEffect(() => {
    if (!editorRef.current || !focusLine) return;
    editorRef.current.revealLineInCenter(focusLine);
    editorRef.current.setPosition({ lineNumber: focusLine, column: 1 });
  }, [focusLine]);

  return (
    <div className="flex flex-col h-full min-h-0 bg-[#1e1e1e]">
      <div className="shrink-0 flex items-center justify-between gap-2 px-3 py-1.5 border-b border-white/[0.06] bg-surface-sidebar/90">
        <div className="flex items-center gap-2 text-2xs text-subtle">
          <Code2 className="h-3.5 w-3.5 text-indigo-400" />
          <span className="font-semibold text-white/90">Mermaid Source</span>
          <span className="rounded bg-white/[0.06] px-1.5 py-0.5 text-3xs uppercase tracking-wider text-indigo-300">
            {diagramType}
          </span>
        </div>
        <div className="flex items-center gap-2 text-2xs">
          {errorCount > 0 && (
            <span className="flex items-center gap-1 text-amber-300">
              <AlertTriangle className="h-3 w-3" />
              {errorCount} issue{errorCount === 1 ? '' : 's'}
            </span>
          )}
          <span className="text-subtle-dim tabular-nums">{lineCount} lines</span>
        </div>
      </div>

      <div className="flex-1 min-h-0">
        <Editor
          height="100%"
          theme="vs-dark"
          language="mermaid"
          value={source}
          onChange={(val) => onChange(val ?? '')}
          onMount={(editor) => {
            editorRef.current = editor;
            ensureMermaidMonacoLanguage();
            applyMermaidEditorMarkers(editor, validationIssues, renderError);
          }}
          options={{
            fontSize: 12.5,
            fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
            minimap: { enabled: false },
            scrollBeyondLastLine: false,
            wordWrap: 'on',
            automaticLayout: true,
            lineNumbers: 'on',
            tabSize: 4,
            padding: { top: 12, bottom: 12 },
            scrollbar: {
              verticalScrollbarSize: 8,
              horizontalScrollbarSize: 8,
            },
          }}
        />
      </div>
    </div>
  );
}
