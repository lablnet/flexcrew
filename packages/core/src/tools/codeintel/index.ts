import { FindReferencesTool } from './findReferences.js';
import { RenameSymbolTool } from './renameSymbol.js';
import { ImportGraphTool } from './importGraph.js';
import { ParseDiagnosticsTool } from './parseDiagnostics.js';

export const findReferencesTool = new FindReferencesTool();
export const renameSymbolTool = new RenameSymbolTool();
export const importGraphTool = new ImportGraphTool();
export const parseDiagnosticsTool = new ParseDiagnosticsTool();

export const CODEINTEL_TOOLS = [
  findReferencesTool,
  renameSymbolTool,
  importGraphTool,
  parseDiagnosticsTool,
];