export const FIND_DESIGN_OVERLAPS_TOOL_DESCRIPTION =
  'Mathematically check the design for layout collisions. Works on the canvas coordinates: it resolves every element to artboard coordinates, ' +
  'measures wrapped text with real line counts, and reports every pair of overlapping elements (including text over text and layers in different frames), ' +
  'text that overflows or is clipped by its box, tiny padded boxes, and elements outside their frame or the artboard. ' +
  'Each problem names both elements, their exact rectangles and a concrete fix (e.g. "move X down to y=…"). ' +
  'ALWAYS call this after building or editing a design (and before saying you are done). If it reports problems, fix every ERROR with update_design_canvas ' +
  '(or auto_layout), then call it again — repeat until it reports [LAYOUT OK] for every artboard.';
