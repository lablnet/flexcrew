export const VALIDATE_MERMAID_TOOL_DESCRIPTION =
  'Validate Mermaid syntax and structure for a diagram page or raw Mermaid source string. ' +
  'Checks for valid diagram declaration headers, accidental Markdown fences, unclosed subgraph/loop/alt/brace blocks, ' +
  'unquoted special characters in node labels, dangling arrows, and missing sequence message text. ' +
  'ALWAYS run this after writing or editing a diagram, fix any reported errors via update_diagram, and re-validate until clean.';
