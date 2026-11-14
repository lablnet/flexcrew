import { useCallback, useEffect, useMemo, useRef } from 'react';
import type * as monaco from 'monaco-editor';
import type { DiagramValidationIssue } from '@flexcrew/core/services/diagram/mermaidValidator.js';
import { guardDispose } from '../lib/safeDispose.js';
import type { MermaidRenderErrorInfo } from '../lib/mermaidRender.js';
import {
  applyMermaidEditorMarkers,
  ensureMermaidMonacoLanguage,
} from '../lib/mermaidMonaco.js';

interface UseMermaidCodeEditorOptions {
  source: string;
  validationIssues: DiagramValidationIssue[];
  renderError: MermaidRenderErrorInfo | null;
  focusLine: number | null;
}

/** Headless Monaco lifecycle controller for Mermaid language registration, markers, and line focus. */
export function useMermaidCodeEditor({
  source,
  validationIssues,
  renderError,
  focusLine,
}: UseMermaidCodeEditorOptions) {
  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);

  const lineCount = useMemo(
    () => (source ? source.split(/\r?\n/).length : 0),
    [source],
  );

  const errorCount = useMemo(
    () => validationIssues.filter((i) => i.severity === 'error').length + (renderError ? 1 : 0),
    [validationIssues, renderError],
  );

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

  const onMount = useCallback(
    (editor: monaco.editor.IStandaloneCodeEditor) => {
      editorRef.current = guardDispose(editor);
      ensureMermaidMonacoLanguage();
      applyMermaidEditorMarkers(editor, validationIssues, renderError);
    },
    [validationIssues, renderError],
  );

  return {
    lineCount,
    errorCount,
    onMount,
  };
}
