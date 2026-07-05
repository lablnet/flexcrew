export const EXPORT_DESIGN_TOOL_DESCRIPTION =
  'Export the current design document to a file. ' +
  'Formats: fig (Figma-compatible archive with nested frame/group structure), xd (Adobe XD archive), svg (flat vector — frames and groups are resolved to absolute coordinates), html (self-contained interactive prototype: screens linked by click hotspots with transitions, hover/pressed states and element animations that play in any browser). ' +
  'The export preserves the full layer hierarchy including nested frames and groups with parentId relationships. ' +
  'Files are saved under outputs/exports/ in the selected design workspace folder. ' +
  'Call this after the design is complete, or when the user asks to export.';
