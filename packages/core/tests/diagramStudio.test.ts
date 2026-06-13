import { afterEach, describe, expect, it } from 'vitest';
import { mkdtempSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  DiagramStore,
  buildMermaidInitConfig,
  computeRasterExportPlan,
  detectDiagramDirection,
  detectDiagramType,
  formatDiagramIssues,
  prepareStandaloneSvg,
  resolveDiagramExportBackground,
  setDiagramRenderBridge,
  validateMermaidSource,
} from '../src/services/diagram/index.js';
import {
  ReadDiagramTool,
  UpdateDiagramTool,
  ValidateMermaidTool,
  ExportDiagramTool,
} from '../src/tools/diagram/index.js';
import { CoreTool } from '../src/tools/base.js';
import { Workspace } from '../src/workspace/Workspace.js';
import { createAgent } from '../src/agent/factory.js';
import { DiagramAgent } from '../src/agent/DiagramAgent.js';
import { inferRoleFromMode, ROLE_POLICIES } from '../src/agent/roles.js';
import { getAgentTools } from '../src/agent/graph/builder.js';
import {
  defaultSessionName,
  filterSessionsForTab,
  freshSessionName,
  isCodeSessionName,
  isDiagramSessionName,
  sessionModeForName,
} from '../src/utils/sessionNames.js';

const tempDirs: string[] = [];

function makeTempDir(prefix = 'diagram-test-'): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  setDiagramRenderBridge(null);
  DiagramStore.clearContext();
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe('DiagramStore persistence and revisions', () => {
  it('loads an empty workbook, supports multi-page CRUD, searchReplace, and caps revisions at 30', () => {
    const root = makeTempDir();
    const store = new DiagramStore(root, 'diagram-session-1');

    let doc = store.load();
    expect(doc.pages).toHaveLength(1);
    expect(doc.activePageId).toBe('page-1');

    doc = DiagramStore.applyPatch(doc, {
      documentName: 'Auth Architecture',
      pageName: 'Overview',
      source: 'flowchart TB\n    A["Client"] --> B["API"]',
      author: 'agent',
      summary: 'Initial diagram',
    });
    expect(doc.pages[0].diagramType).toBe('flowchart');
    expect(doc.pages[0].direction).toBe('TB');
    expect(doc.pages[0].revisions).toHaveLength(1);

    doc = DiagramStore.applyPatch(doc, {
      searchReplace: [{ search: 'B["API"]', replace: 'B["API Gateway"]' }],
      author: 'user',
      summary: 'Clarified gateway',
    });
    expect(doc.pages[0].source).toContain('API Gateway');
    expect(doc.pages[0].revisions).toHaveLength(2);

    // Add 32 more revisions to verify 30-entry ring buffer cap.
    for (let i = 0; i < 32; i++) {
      doc = DiagramStore.applyPatch(doc, {
        source: `flowchart TB\n    A --> N${i}`,
        author: 'user',
        summary: `Edit ${i}`,
      });
    }
    expect(doc.pages[0].revisions).toHaveLength(30);

    // Restore an earlier revision.
    const oldest = doc.pages[0].revisions[0];
    doc = DiagramStore.restoreRevision(doc, doc.pages[0].id, oldest.id);
    expect(doc.pages[0].source).toBe(oldest.source);

    // Add a second page, duplicate it, then remove pages while preserving at least 1.
    doc = DiagramStore.applyPatch(doc, {
      addPage: {
        id: 'seq',
        name: 'Auth Sequence',
        source: 'sequenceDiagram\n    User->>API: Login',
      },
      author: 'agent',
    });
    expect(doc.pages).toHaveLength(2);
    expect(doc.activePageId).toBe('seq');

    doc = DiagramStore.applyPatch(doc, { duplicatePageId: 'seq', author: 'user' });
    expect(doc.pages).toHaveLength(3);

    store.save(doc);
    const reloaded = new DiagramStore(root, 'diagram-session-1').load();
    expect(reloaded.pages).toHaveLength(3);
    expect(reloaded.name).toBe('Auth Architecture');

    const pruned = DiagramStore.applyPatch(reloaded, {
      removePageIds: reloaded.pages.map((p) => p.id),
    });
    expect(pruned.pages).toHaveLength(1);
  });

  it('resolves the latest worked-on diagram session across reloads while preferring non-empty workbooks', async () => {
    const root = makeTempDir();
    expect(DiagramStore.latestSessionName(root)).toBeNull();

    const first = new DiagramStore(root, 'diagram-2026-11-16-10-00');
    const firstDoc = DiagramStore.applyPatch(first.load(), {
      source: 'flowchart LR\n  A --> B',
      author: 'user',
    });
    first.save(firstDoc);

    // Ensure distinct updatedAt timestamps between saves.
    await new Promise((resolve) => setTimeout(resolve, 10));

    // Simulate an empty auto-created session saved after the worked-on session.
    const emptySecond = new DiagramStore(root, 'diagram-2026-11-16-11-00');
    emptySecond.load();

    // Non-diagram sessions should not be selected even if saved under diagrams.
    const stray = new DiagramStore(root, 'chat-2026-11-16-12-00');
    const strayDoc = DiagramStore.applyPatch(stray.load(), {
      source: 'flowchart LR\n  X --> Y',
    });
    stray.save(strayDoc);

    expect(DiagramStore.latestSessionName(root)).toBe('diagram-2026-11-16-10-00');

    await new Promise((resolve) => setTimeout(resolve, 10));

    // Once a newer diagram session actually has content, it wins.
    const emptyUpdated = DiagramStore.applyPatch(emptySecond.load(), {
      source: 'sequenceDiagram\n  Alice->>Bob: Hi',
      author: 'agent',
    });
    emptySecond.save(emptyUpdated);
    expect(DiagramStore.latestSessionName(root)).toBe('diagram-2026-11-16-11-00');
  });
});

describe('mermaidValidator diagnostics', () => {
  it('detects diagram types and directions accurately', () => {
    expect(detectDiagramType('flowchart LR\n  A --> B')).toBe('flowchart');
    expect(detectDiagramDirection('flowchart lr\n  A --> B')).toBe('LR');
    expect(detectDiagramType('%% comment\nsequenceDiagram\n  A->>B: Hi')).toBe('sequence');
    expect(detectDiagramType('erDiagram\n  USER ||--o{ ORDER : places')).toBe('er');
    expect(detectDiagramType('architecture-beta\n  service api(server)[API]')).toBe('architecture');
    expect(detectDiagramType('C4Context\n  Person(u, "User")')).toBe('c4');
    expect(detectDiagramType('stateDiagram-v2\n  [*] --> Idle')).toBe('state');
    expect(detectDiagramType('classDiagram\n  class Foo')).toBe('class');
    expect(detectDiagramType('mindmap\n  root((Idea))')).toBe('mindmap');
  });

  it('validates clean diagrams including quoted parens and cylinder shapes without false positives', () => {
    const valid = `flowchart TB
    api["API Gateway (v2)"] --> db[("Postgres DB")]
    subgraph Backend
        api --> worker["Async<br/>Worker"]
    end`;
    expect(validateMermaidSource(valid)).toEqual([]);
  });

  it('catches markdown fences, unquoted parens, unclosed subgraphs, dangling arrows, and broken sequence lines', () => {
    const fenced = validateMermaidSource('```mermaid\nflowchart TB\n  A --> B\n```');
    expect(fenced.some((i) => i.message.includes('Markdown code fence'))).toBe(true);

    const badFlow = validateMermaidSource(
      'flowchart TB\n  subgraph Core\n    api[API (v2)] -->\n',
    );
    expect(badFlow.some((i) => i.message.includes('Unquoted special character'))).toBe(true);
    expect(badFlow.some((i) => i.message.includes('missing a target node'))).toBe(true);
    expect(badFlow.some((i) => i.message.includes('Unclosed "subgraph"'))).toBe(true);
    expect(formatDiagramIssues(badFlow)).toContain('ERROR');

    const badSeq = validateMermaidSource('sequenceDiagram\n  alt ok\n    A->>B\n');
    expect(badSeq.some((i) => i.message.includes('missing ": message text"'))).toBe(true);
    expect(badSeq.some((i) => i.message.includes('Unclosed "alt"'))).toBe(true);

    const badEr = validateMermaidSource('erDiagram\n  USER {\n    uuid id\n');
    expect(badEr.some((i) => i.message.includes('Unclosed "{"'))).toBe(true);
  });
});

describe('Diagram agent tools', () => {
  it('supports read_diagram, update_diagram, validate_mermaid, and export_diagram', async () => {
    const storeRoot = makeTempDir('diagram-store-');
    const workspaceRoot = makeTempDir('diagram-ws-');
    DiagramStore.setContext(storeRoot, 'diagram-test');
    CoreTool.setWorkspace(new Workspace(workspaceRoot));

    const updateTool = new UpdateDiagramTool();
    const readTool = new ReadDiagramTool();
    const validateTool = new ValidateMermaidTool();
    const exportTool = new ExportDiagramTool();

    const updateOut = await updateTool._call({
      document_name: 'Checkout Service',
      page_name: 'Checkout Flow',
      source: 'flowchart LR\n  User["User"] --> Cart["Cart Service"]\n  Cart --> Pay["Stripe"]',
      summary: 'Created checkout flow',
    });
    expect(updateOut).toContain('[OK] Diagram updated');
    expect(updateOut).toContain('[OK] Mermaid syntax is valid');

    const readOut = JSON.parse(await readTool._call({}));
    expect(readOut.documentName).toBe('Checkout Service');
    expect(readOut.targetPage.name).toBe('Checkout Flow');
    expect(readOut.targetPage.diagramType).toBe('flowchart');

    const valOut = await validateTool._call({});
    expect(valOut).toContain('[OK] Mermaid syntax is valid');

    // Export MMD and fallback SVG without render bridge.
    const mmdOut = await exportTool._call({ format: 'mmd', filename: 'checkout' });
    expect(mmdOut).toContain('outputs/exports/checkout.mmd');
    expect(existsSync(join(workspaceRoot, 'outputs/exports/checkout.mmd'))).toBe(true);

    const svgOut = await exportTool._call({ format: 'svg', filename: 'checkout' });
    expect(svgOut).toContain('outputs/exports/checkout.svg');
    const svgContent = readFileSync(join(workspaceRoot, 'outputs/exports/checkout.svg'), 'utf-8');
    expect(svgContent).toContain('<svg');

    // Export PNG & PDF via render bridge.
    setDiagramRenderBridge(async (req) => {
      if (req.format === 'png') return Buffer.from('89504e470d0a1a0a', 'hex');
      if (req.format === 'pdf') return Buffer.from('%PDF-1.4\n', 'utf-8');
      return Buffer.from('<svg></svg>', 'utf-8');
    });

    const pngOut = await exportTool._call({ format: 'png', filename: 'checkout-2x', scale: 2 });
    expect(pngOut).toContain('outputs/exports/checkout-2x.png');
    expect(readFileSync(join(workspaceRoot, 'outputs/exports/checkout-2x.png')).subarray(0, 4).toString('hex')).toBe('89504e47');

    const pdfOut = await exportTool._call({ format: 'pdf', filename: 'checkout-doc' });
    expect(pdfOut).toContain('outputs/exports/checkout-doc.pdf');
    expect(readFileSync(join(workspaceRoot, 'outputs/exports/checkout-doc.pdf'), 'utf-8')).toContain('%PDF-');
  });
});

describe('DiagramAgent role policy and session routing', () => {
  it('registers DiagramAgent, scoped tools, and diagram-* session namespace', () => {
    expect(inferRoleFromMode('diagram')).toBe('diagram');
    expect(isDiagramSessionName('diagram-123')).toBe(true);
    expect(isCodeSessionName('diagram-123')).toBe(false);
    expect(sessionModeForName('diagram-123')).toBe('diagram');
    expect(defaultSessionName('diagram')).toMatch(/^diagram-/);
    expect(freshSessionName('diagram')).toMatch(/^diagram-/);

    const sessions = [{ name: 'diagram-a' }, { name: 'code-b' }, { name: 'design-c' }] as any[];
    expect(filterSessionsForTab('diagram', sessions)).toHaveLength(1);
    expect(filterSessionsForTab('code', sessions)).toHaveLength(1);

    const allowed = ROLE_POLICIES.diagram.allowedTools ?? [];
    expect(allowed).toEqual(
      expect.arrayContaining(['read_diagram', 'update_diagram', 'validate_mermaid', 'export_diagram']),
    );
    expect(ROLE_POLICIES.diagram.disallowedTools).toEqual(
      expect.arrayContaining(['edit_file', 'write_file', 'run_shell']),
    );

    const tools = getAgentTools({
      role: 'diagram',
      agentMode: 'diagram',
      config: {
        allowedTools: ROLE_POLICIES.diagram.allowedTools,
        disallowedTools: ROLE_POLICIES.diagram.disallowedTools,
      },
      extraTools: [],
      mcpTools: [],
    } as any);
    const toolNames = tools.map((t) => t.name);
    expect(toolNames).toEqual(
      expect.arrayContaining(['read_diagram', 'update_diagram', 'validate_mermaid', 'export_diagram']),
    );
    expect(toolNames).not.toContain('edit_file');
    expect(toolNames).not.toContain('run_shell');

    const root = makeTempDir('diagram-agent-');
    const agent = createAgent({
      projectRoot: root,
      sessionStoreRoot: root,
      agentMode: 'diagram',
      persistHistory: false,
      model: 'openai:gpt-4o-mini',
    });
    expect(agent).toBeInstanceOf(DiagramAgent);
    expect(agent.role).toBe('diagram');
    expect(agent.agentMode).toBe('diagram');
  });
});

describe('svgExportUtils normalization and raster scaling', () => {
  it('normalizes Mermaid responsive SVGs with explicit pixel size, padded viewBox, and theme background rect', () => {
    const rawSvg = '<svg id="m1" width="100%" style="max-width: 800px; background-color: transparent;" viewBox="0 0 800 600"><g><rect width="100" height="40"/></g></svg>';
    const prepared = prepareStandaloneSvg(rawSvg, {
      theme: 'dark',
      format: 'svg',
      padding: 28,
    });

    expect(prepared.background).toBe('#0f1016');
    expect(prepared.bounds).toEqual({
      x: -28,
      y: -28,
      width: 856,
      height: 656,
      viewBox: '-28 -28 856 656',
    });
    expect(prepared.svg).toContain('width="856" height="656" viewBox="-28 -28 856 656"');
    expect(prepared.svg).not.toContain('width="100%"');
    expect(prepared.svg).toContain('<rect data-diagram-bg="true" x="-28" y="-28" width="856" height="656" fill="#0f1016"/>');
    expect(resolveDiagramExportBackground('default', undefined, 'png')).toBe('#ffffff');
    expect(resolveDiagramExportBackground('dark', 'transparent', 'png')).toBe('transparent');
  });

  it('expands viewBox by unioning negative and overflowing getBBox coordinates', () => {
    const rawSvg = '<svg id="m2" viewBox="0 0 400 200"><g/></svg>';
    const prepared = prepareStandaloneSvg(rawSvg, {
      theme: 'default',
      format: 'png',
      bbox: { x: -40, y: -15, width: 520, height: 260 },
      padding: 20,
    });

    expect(prepared.bounds).toEqual({
      x: -60,
      y: -35,
      width: 560,
      height: 300,
      viewBox: '-60 -35 560 300',
    });
  });

  it('computes full 2x canvas sizes and viewport-fit downscaling when OS clamps BrowserWindow bounds', () => {
    const fullPlan = computeRasterExportPlan({ width: 1400, height: 900 }, 2, 4096);
    expect(fullPlan.pixelScale).toBe(2);
    expect(fullPlan.canvasWidth).toBe(2800);
    expect(fullPlan.canvasHeight).toBe(1800);
    expect(fullPlan.cssScale).toBe(1);

    const clampedFallback = computeRasterExportPlan(
      { width: 2200, height: 1400 },
      2,
      4096,
      { width: 1440, height: 900 },
    );
    expect(clampedFallback.cssScale).toBeCloseTo(900 / 1400, 5);
    expect(clampedFallback.captureWidth).toBeLessThanOrEqual(1440);
    expect(clampedFallback.captureHeight).toBeLessThanOrEqual(900);
    expect(clampedFallback.canvasWidth).toBeLessThanOrEqual(4096);
  });

  it('builds shared Mermaid init configs for dark preview and offscreen vector export', () => {
    const offscreen = buildMermaidInitConfig('dark', 'handDrawn', false);
    expect(offscreen.theme).toBe('dark');
    expect(offscreen.look).toBe('handDrawn');
    expect(offscreen.flowchart.htmlLabels).toBe(false);
    expect(offscreen.themeVariables?.background).toBe('#0f1016');

    const live = buildMermaidInitConfig('default', 'classic', true);
    expect(live.flowchart.htmlLabels).toBe(true);
    expect(live.themeVariables).toBeUndefined();
  });
});
