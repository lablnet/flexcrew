/**
 * Diagram workbook types for the Diagram agent and Mermaid Studio.
 */

export type DiagramType =
  | 'flowchart'
  | 'sequence'
  | 'er'
  | 'architecture'
  | 'class'
  | 'state'
  | 'mindmap'
  | 'timeline'
  | 'gantt'
  | 'gitGraph'
  | 'pie'
  | 'quadrant'
  | 'xychart'
  | 'c4'
  | 'other';

export type DiagramTheme = 'dark' | 'default' | 'neutral' | 'forest' | 'base';

export type DiagramLook = 'classic' | 'handDrawn';

export type DiagramDirection = 'TD' | 'TB' | 'LR' | 'RL' | 'BT';

export type DiagramExportFormat = 'svg' | 'png' | 'pdf' | 'mmd';

export interface DiagramRevision {
  id: string;
  timestamp: string;
  source: string;
  summary?: string;
  author: 'agent' | 'user';
}

export interface DiagramPage {
  id: string;
  name: string;
  diagramType: DiagramType;
  source: string;
  notes?: string;
  theme: DiagramTheme;
  look: DiagramLook;
  direction?: DiagramDirection;
  revisions: DiagramRevision[];
}

export interface DiagramDocument {
  version: 1;
  sessionName?: string;
  name: string;
  updatedAt: string;
  activePageId: string;
  pages: DiagramPage[];
}

export interface DiagramSearchReplace {
  search: string;
  replace: string;
}

export interface DiagramAddPageInput {
  id?: string;
  name: string;
  source?: string;
  diagramType?: DiagramType;
  theme?: DiagramTheme;
  look?: DiagramLook;
  direction?: DiagramDirection;
  notes?: string;
}

export interface DiagramCanvasPatch {
  targetSessionName?: string;
  documentName?: string;
  activePageId?: string;
  pageId?: string;
  pageName?: string;
  source?: string;
  searchReplace?: DiagramSearchReplace[];
  theme?: DiagramTheme;
  look?: DiagramLook;
  direction?: DiagramDirection;
  notes?: string;
  addPage?: DiagramAddPageInput;
  duplicatePageId?: string;
  removePageIds?: string[];
  author?: 'agent' | 'user';
  summary?: string;
}

export function createEmptyDiagramPage(
  id = 'page-1',
  name = 'Diagram 1',
): DiagramPage {
  return {
    id,
    name,
    diagramType: 'other',
    source: '',
    theme: 'dark',
    look: 'classic',
    revisions: [],
  };
}

export function createEmptyDiagramDocument(name = 'Untitled Diagram'): DiagramDocument {
  const first = createEmptyDiagramPage('page-1', 'Diagram 1');
  return {
    version: 1,
    name,
    updatedAt: new Date().toISOString(),
    activePageId: first.id,
    pages: [first],
  };
}
