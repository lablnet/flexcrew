# Diagram Studio

FlexCrew Desktop includes a dedicated **Diagram** mode (`diagram-*` sessions) powered by `DiagramAgent`. The agent combines specialized diagram tools (`read_diagram`, `update_diagram`, `validate_mermaid`, `export_diagram`) with read-only codebase exploration and search tools (`read_file`, `list_files`, `project_tree`, `text_search`, `symbol_search`, `glob_find`) so it can generate accurate architecture, sequence, ER, state, and flowchart diagrams directly from project source code without modifying application files.

Multi-page diagram workbooks persist atomically at `~/.flexcrew/projects/<slug>/diagrams/<session>.json` alongside up to 50 versioned history snapshots for instant undo and point-in-time restoration. Every Mermaid edit is syntax-checked before it reaches the workbook across 12 supported diagram families: `flowchart`, `sequence`, `er`, `state`, `class`, `architecture`, `c4`, `gantt`, `mindmap`, `timeline`, `gitgraph`, and `pie`.

In the studio workspace, you can switch between **Canvas**, **Split**, and **Code** layouts, resize panes with draggable split handles (**Chat ↔ Studio** and **Code ↔ Canvas**), edit Mermaid source in **Monaco Editor** with live diagnostics, toggle **Rough.js** hand-drawn **Sketch** mode, choose from 5 color themes (`dark-indigo`, `light-clean`, `blueprint`, `emerald`, `monochrome`), pan/zoom/fit to screen, and export full-bounds deliverables (**PNG 1x/2x/3x**, **SVG**, **PDF**, **MMD**, plus one-click **Copy PNG** and **Copy MMD**).

Mermaid code fences rendered in any chat transcript include interactive **Inline Mermaid** previews with **Preview / Code** switching, **Copy**, zoom **Modal**, and **Open in Diagram Studio** promotion.
