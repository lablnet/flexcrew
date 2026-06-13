export const UPDATE_DIAGRAM_TOOL_DESCRIPTION = `
Create or update Mermaid diagrams in the live Diagram Studio workbook.

## Supported Diagram Types
- Flowcharts & Architecture: \`flowchart TB\` / \`flowchart LR\`, \`architecture-beta\`, \`C4Context\` / \`C4Container\`
- Sequence Diagrams: \`sequenceDiagram\`
- Entity-Relationship (ER): \`erDiagram\`
- Class & State: \`classDiagram\`, \`stateDiagram-v2\`
- Planning & Knowledge: \`mindmap\`, \`timeline\`, \`gantt\`, \`gitGraph\`, \`pie\`, \`quadrantChart\`, \`xychart-beta\`

## Mermaid Syntax Rules (Prevent Render Errors)
1. Pass raw Mermaid syntax ONLY — NEVER wrap \`source\` in Markdown \`\`\`mermaid fences.
2. Always quote flowchart labels containing parentheses, brackets, colons, or slashes:
   - Good: \`api["API Gateway (Kong)"]\`
   - Bad: \`api[API Gateway (Kong)]\`
3. Use clear, human-readable node IDs (e.g. \`authSvc\`, \`pgDb\`) and group subsystems with \`subgraph\` ... \`end\`.
4. For complex systems, split views across multiple tabs using \`add_page\` (e.g. Architecture, Request Sequence, ER Schema).
5. Use \`source\` for full creation/rewrites, or \`search_replace\` with exact unique snippets for surgical edits on large diagrams.
6. Every update automatically runs structural validation and saves a revision snapshot. Fix any reported errors before finishing.
`.trim();
