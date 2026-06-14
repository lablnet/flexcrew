/** Product-grounded Diagram Studio guide, shared by development and static page generation. */
/** @type {import('../src/components/FeatureDirectory.js').Feature} */
export const diagrams = {
  slug: 'diagrams',
  title: 'Diagram Studio',
  category: 'Coding & creation',
  status: 'current',
  eyebrow: 'ARCHITECTURE IN MOTION. CODE TO CANVAS.',
  headline: 'Turn codebases, systems, and workflows into multi-page Mermaid diagrams you can inspect, edit, and export.',
  summary: 'Collaborate with a codebase-aware Diagram Agent in an interactive Mermaid Studio featuring multi-page workbooks, live Monaco editing, hand-drawn sketch mode, version history, and full-bounds SVG, PNG, PDF, and MMD exports.',
  intro: [
    'Diagram Studio pairs conversational architecture discovery with an interactive multi-page Mermaid workbench in FlexCrew Desktop. Ask the Diagram Agent to read your project, trace service boundaries or request lifecycles, and build multi-page diagram workbooks without guessing file names or inventing non-existent APIs.',
    'Every page combines a live pan-and-zoom SVG canvas with a syntax-highlighted Monaco Mermaid editor in your choice of Canvas, Split, or Code views. Switch between crisp vector themes and Rough.js hand-drawn sketch rendering, step back through up to 50 versioned history snapshots, promote inline Mermaid blocks from any chat, and export full-bounds PNG, SVG, PDF, or `.mmd` deliverables.',
  ],
  highlights: [
    'Codebase-aware Diagram Agent',
    'Multi-page Mermaid workbooks (12 diagram types)',
    'Canvas, Split & Code views with draggable resizers',
    'Monaco Mermaid editor with live syntax diagnostics',
    'Hand-drawn Rough.js sketch mode & 5 color themes',
    '50-snapshot version history & instant undo',
    'Full-bounds PNG (1x–3x), SVG, PDF & MMD exports',
    'Interactive inline Mermaid blocks in any chat',
  ],
  image: {
    id: 'overview',
    title: 'Diagram Studio in the desktop workspace',
    description: 'Add a full desktop capture showing the Diagram Agent conversation, Monaco Mermaid editor, and interactive vector canvas side by side.',
  },
  sections: [
    {
      id: 'code-to-diagram',
      title: 'Generate architecture and sequence diagrams directly from your codebase',
      paragraphs: [
        'Instead of prompting a generic chat window to hallucinate boxes, the Diagram Agent runs with read-only access to your workspace using file reading, tree listing, globbing, text search, and symbol lookup tools. It inspects the real modules, handlers, and data models before proposing a diagram.',
        'Because Diagram Studio runs as a dedicated specialist role without shell or code-edit permissions, you can explore unfamiliar repositories safely while producing system architecture, sequence, entity-relationship, state machine, C4, gantt, mindmap, timeline, gitgraph, class, and pie diagrams.',
      ],
      example: 'Trace the authentication and session restoration flow across packages/core and apps/desktop, and build a two-page workbook with a System Architecture flowchart and an IPC Sequence diagram.',
    },
    {
      id: 'multi-page-studio',
      title: 'Organize complex systems into multi-page workbooks with resizable split views',
      paragraphs: [
        'Complex projects rarely fit cleanly inside a single chart. Diagram Studio organizes related views—such as a high-level system overview, a request sequence flow, and a storage schema—as pages inside a single atomic workbook tied to your session.',
        'Add, rename, duplicate, or switch pages from the tab strip, and arrange your workspace across Canvas, Split, and Code modes. Draggable split-pane handles resize both the chat panel and the Monaco code editor smoothly so you always have room for dense diagrams.',
      ],
      image: {
        id: 'multi-page-studio',
        title: 'Multi-page workbook tabs and split editor',
        description: 'Add a capture showing multiple diagram page tabs, the resizable Monaco code pane, and the interactive canvas.',
      },
    },
    {
      id: 'live-validation',
      title: 'Validated Mermaid patches and live Monaco syntax diagnostics',
      paragraphs: [
        'Both human edits and agent tool calls (`update_diagram` and `validate_mermaid`) validate Mermaid syntax before accepting workbook changes. When you edit Mermaid code manually in the embedded Monaco editor, syntax errors surface immediately with line markers while keeping your previous valid diagram visible until the fix completes.',
        'Starting from scratch is just as fast: choose from built-in starter templates in the empty state or import an existing `.mmd` source snippet directly into a workbook page.',
      ],
    },
    {
      id: 'themes-and-sketch',
      title: 'Switch between clean technical themes and hand-drawn Rough.js sketch mode',
      paragraphs: [
        'Tailor the visual presentation to match docs, terminal previews, or whiteboard discussions. Pick from five studio palettes—Dark Indigo, Light Clean, Blueprint, Emerald, and Monochrome—or turn on Sketch mode to transform rigid geometric primitives into organic hand-drawn Rough.js strokes and fills.',
        'Pan with mouse dragging, zoom with cursor controls or fit-to-screen, and toggle the subtle dot grid without altering your underlying Mermaid source.',
      ],
      image: {
        id: 'sketch-themes',
        title: 'Hand-drawn sketch mode and theme presets',
        description: 'Add a capture comparing Dark Indigo, Blueprint, and Rough.js hand-drawn sketch styling on an architecture diagram.',
      },
      example: 'Convert the service dependency graph to a left-to-right flowchart and switch the page to Blueprint with Sketch mode enabled.',
    },
    {
      id: 'inline-chat-blocks',
      title: 'Preview, zoom, and promote inline Mermaid blocks from any chat',
      paragraphs: [
        'Whenever any agent responds with a fenced Mermaid code block inside a normal conversation, FlexCrew renders an interactive inline diagram card right inside the message timeline. You can toggle between Preview and Code views, inspect large graphs in a zoomable modal, or copy the Mermaid source.',
        'When a quick chat sketch deserves further iteration, click Open in Diagram Studio to promote that diagram into a full multi-page workbook ready for refinement and export.',
      ],
    },
    {
      id: 'exports-and-history',
      title: 'Export full-bounds PNG, SVG, PDF, and MMD with 50-snapshot version history',
      paragraphs: [
        'Diagram Studio measures true SVG bounding boxes rather than clipping to your current scroll viewport. Export full diagrams as standalone vector SVG, high-resolution PNG (at 1x, 2x, or 3x scale), printable PDF, or plain `.mmd` source files—or copy the full rendered PNG or Mermaid code straight to your clipboard in one click.',
        'Every workbook edit—whether made in the Monaco editor or applied by the Diagram Agent—records an immutable snapshot inside up to 50 history entries, letting you undo immediately or restore any earlier revision.',
      ],
      image: {
        id: 'exports-history',
        title: 'Full-bounds exports and version history popover',
        description: 'Add a capture showing the Export menu (PNG 2x, SVG, PDF, MMD) and the 50-snapshot History restore popover.',
      },
    },
  ],
  workflow: [
    'Switch to Diagram mode in FlexCrew Desktop or click Open in Diagram Studio on an inline chat diagram.',
    'Ask the Diagram Agent to inspect modules or flows in your repository, or start from a template page.',
    'Refine nodes and edges conversationally or edit syntax directly in the resizable Monaco Split view.',
    'Choose a theme preset (such as Dark Indigo, Light Clean, or Blueprint) and optionally enable Rough.js Sketch mode.',
    'Use the 50-snapshot History popover or Undo control if you want to compare or revert earlier revisions.',
    'Export the finished page as full-bounds PNG, SVG, PDF, or MMD—or copy PNG directly to your clipboard.',
  ],
  notes: [
    'Diagram Studio is implemented in FlexCrew Desktop alongside the core `@flexcrew/core` DiagramAgent services and tools.',
    'Supports 12 Mermaid diagram families: flowchart, sequence, ER, state, class, architecture, C4, gantt, mindmap, timeline, gitgraph, and pie.',
    'DiagramAgent has read-only codebase exploration access plus diagram workbook tools (`read_diagram`, `update_diagram`, `validate_mermaid`, `export_diagram`), keeping project source files untouched.',
  ],
  related: ['design', 'build', 'code', 'sessions'],
};
