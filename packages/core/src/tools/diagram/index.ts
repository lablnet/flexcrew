import { ReadDiagramTool } from './readDiagram.js';
import { UpdateDiagramTool } from './updateDiagram.js';
import { ValidateMermaidTool } from './validateMermaid.js';
import { ExportDiagramTool } from './exportDiagram.js';

export { ReadDiagramTool, UpdateDiagramTool, ValidateMermaidTool, ExportDiagramTool };

export const DIAGRAM_TOOLS = [
  new ReadDiagramTool(),
  new UpdateDiagramTool(),
  new ValidateMermaidTool(),
  new ExportDiagramTool(),
];
