export const VALIDATE_DESIGN_TOOL_DESCRIPTION =
  'Validate the structural integrity of the current design across all artboards/pages. ' +
  'Checks for: orphaned parentId references, parents that are not frame/group, circular nesting, ' +
  'duplicate ids, zero/negative sizes, empty text, elements outside their parent or artboard bounds, ' +
  'empty frames, overlapping or colliding siblings (using real wrapped-text sizes), clipped or tiny text, ' +
  'prototype links to missing artboards, unreachable screens, and designs without animations. Returns a list of errors and warnings. ' +
  'ALWAYS call this after building or substantially editing a design, then fix every reported error ' +
  'with update_design_canvas and re-validate until clean — all in the same turn, before telling the user you are done.';
