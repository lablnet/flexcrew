import { loader } from '@monaco-editor/react';
import * as monaco from 'monaco-editor';
import type { DiagramValidationIssue } from '@flexcrew/core/services/diagram/mermaidValidator.js';
import type { MermaidRenderErrorInfo } from './mermaidRender.js';

loader.config({ monaco });

let registered = false;

/** Register Mermaid Monarch tokenizer and dark theme tokens once in Monaco. */
export function ensureMermaidMonacoLanguage(): void {
  if (registered) return;
  registered = true;

  if (!monaco.languages.getLanguages().some((lang) => lang.id === 'mermaid')) {
    monaco.languages.register({ id: 'mermaid' });
    monaco.languages.setMonarchTokensProvider('mermaid', {
      tokenizer: {
        root: [
          [/%%.*$/, 'comment'],
          [/\b(flowchart|graph|sequenceDiagram|erDiagram|architecture-beta|architecture|classDiagram|stateDiagram-v2|stateDiagram|mindmap|timeline|gantt|gitGraph|pie|quadrantChart|xychart-beta|C4Context|C4Container|C4Component|subgraph|end|participant|actor|loop|alt|else|opt|par|and|rect|box|autonumber|note|title|section|class|style|classDef|linkStyle|click|direction|group|service|in)\b/, 'keyword'],
          [/\b(TD|TB|LR|RL|BT|PK|FK|UK)\b/, 'type'],
          [/"[^"]*"/, 'string'],
          [/(-->|---|-\.->|-\.-|==>|<-->|->>|-->>|->|-->|\|\|--o\{|\|\|--\|\||\}o--\|\||\|o--o\|)/, 'operator'],
          [/[\[\](){}:]/, 'delimiter'],
        ],
      },
    });
  }
}

export function applyMermaidEditorMarkers(
  editor: monaco.editor.IStandaloneCodeEditor,
  issues: DiagramValidationIssue[],
  renderError: MermaidRenderErrorInfo | null,
): void {
  const model = editor.getModel();
  if (!model) return;

  const markers: monaco.editor.IMarkerData[] = [];
  for (const issue of issues) {
    const line = Math.max(1, Math.min(model.getLineCount(), issue.line ?? 1));
    markers.push({
      severity: issue.severity === 'error' ? monaco.MarkerSeverity.Error : monaco.MarkerSeverity.Warning,
      message: issue.suggestion ? `${issue.message} (${issue.suggestion})` : issue.message,
      startLineNumber: line,
      startColumn: 1,
      endLineNumber: line,
      endColumn: model.getLineMaxColumn(line),
    });
  }

  if (renderError) {
    const line = Math.max(1, Math.min(model.getLineCount(), renderError.line ?? 1));
    markers.push({
      severity: monaco.MarkerSeverity.Error,
      message: renderError.message,
      startLineNumber: line,
      startColumn: 1,
      endLineNumber: line,
      endColumn: model.getLineMaxColumn(line),
    });
  }

  monaco.editor.setModelMarkers(model, 'mermaid-validator', markers);
}
