export const UPDATE_DESIGN_CANVAS_TOOL_DESCRIPTION =
  'Add, update, or remove layers on the design canvas artboard (Figma-like layer model). ' +
  'Use for all visual changes — rectangles, text, buttons, cards, navbars, images, etc. ' +
  'Every element is a layer: set `name` for the layers panel, `zIndex` for stacking order. ' +
  'Elements use pixel coordinates relative to the artboard top-left. ' +
  'Call read_design_canvas first to inspect current state. Canvas auto-saves to the session.';