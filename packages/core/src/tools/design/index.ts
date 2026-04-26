import { UpdateDesignCanvasTool } from './updateCanvas.js';
import { ReadDesignCanvasTool } from './readCanvas.js';
import { ExportDesignTool } from './exportDesign.js';
import { PlaceReferenceImageTool } from './placeReferenceImage.js';

export const DESIGN_TOOLS = [
  new UpdateDesignCanvasTool(),
  new ReadDesignCanvasTool(),
  new ExportDesignTool(),
  new PlaceReferenceImageTool(),
];