/**
 * Barrel export for Cowork knowledge-work deliverable tools.
 */
import { OrganizeFolderTool } from './organizeFolder.js';
import { ExportDeliverableTool } from './exportDeliverable.js';
import { CreateSpreadsheetTool } from './createSpreadsheet.js';
import { CreateDocumentTool } from './createDocument.js';
import { CreatePresentationTool } from './createPresentation.js';

export const organizeFolderTool = new OrganizeFolderTool();
export const exportDeliverableTool = new ExportDeliverableTool();
export const createSpreadsheetTool = new CreateSpreadsheetTool();
export const createDocumentTool = new CreateDocumentTool();
export const createPresentationTool = new CreatePresentationTool();

export const COWORK_TOOLS = [
  organizeFolderTool,
  exportDeliverableTool,
  createSpreadsheetTool,
  createDocumentTool,
  createPresentationTool,
];