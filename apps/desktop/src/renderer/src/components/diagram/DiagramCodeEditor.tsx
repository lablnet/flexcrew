import { useTheme } from '@flexcrew/ui';
import Editor from '@monaco-editor/react';
import { AlertTriangle, Code2 } from 'lucide-react';
import type { DiagramValidationIssue } from '@flexcrew/core/services/diagram/mermaidValidator.js';
import type { DiagramType } from '@flexcrew/core/types/diagram.js';
import type { MermaidRenderErrorInfo } from '../../lib/mermaidRender.js';
import { useMermaidCodeEditor } from '../../hooks/useMermaidCodeEditor.js';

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
  const { resolvedMode } = useTheme();
  const { lineCount, errorCount, onMount } = useMermaidCodeEditor({
    source,
    validationIssues,
    renderError,
    focusLine,
  });

  return (
    <div className="flex flex-col h-full min-h-0 bg-surface-code">
      <div className="shrink-0 flex items-center justify-between gap-2 px-3 py-1.5 border-b border-white/[0.06] bg-surface-sidebar/90">
        <div className="flex min-w-0 items-center gap-2 text-2xs text-subtle">
          <Code2 className="h-3.5 w-3.5 shrink-0 text-indigo-400" />
          <span className="min-w-0 truncate font-semibold text-white/90">Mermaid Source</span>
          <span className="rounded bg-white/[0.06] px-1.5 py-0.5 text-3xs uppercase tracking-wider text-indigo-300">
            {diagramType}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-2 whitespace-nowrap text-2xs">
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
          theme={resolvedMode === 'dark' ? 'vs-dark' : 'light'}
          language="mermaid"
          value={source}
          onChange={(val) => onChange(val ?? '')}
          onMount={onMount}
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
