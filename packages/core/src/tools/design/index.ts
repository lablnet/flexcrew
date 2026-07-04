import { UpdateDesignCanvasTool } from './updateCanvas.js';
import { ReadDesignCanvasTool } from './readCanvas.js';
import { ExportDesignTool } from './exportDesign.js';
import { PlaceReferenceImageTool } from './placeReferenceImage.js';
import { ValidateDesignTool } from './validateDesign.js';
import { FindDesignOverlapsTool } from './findOverlaps.js';

export const DESIGN_TOOLS = [
  new UpdateDesignCanvasTool(),
  new ReadDesignCanvasTool(),
  new ValidateDesignTool(),
  new FindDesignOverlapsTool(),
  new ExportDesignTool(),
  new PlaceReferenceImageTool(),
];