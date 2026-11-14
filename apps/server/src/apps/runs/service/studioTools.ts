import { tool } from '@langchain/core/tools';
import { z } from 'zod';
import type { Database } from '../../../core/ports/database.js';
import { designNodeSchema } from '../../designs/validations/designNode.js';
import type { AgentTool } from './agentLoop.js';

export type StudioMode = 'design' | 'diagram' | 'datahub' | 'finance';
export const STUDIO_MODES: readonly StudioMode[] = ['design', 'diagram', 'datahub', 'finance'];

const id = z.uuid();
const OK = (text: string): string => `[OK] ${text}`;

/** What the model is told in each studio. Tools below are the only way it changes the user's documents. */
export const STUDIO_PROMPTS: Record<StudioMode, string> = {
  diagram: '\n\nYou are in Diagram Studio. Create and edit Mermaid diagrams with the diagram tools. Always read a diagram before changing it, and write complete, valid Mermaid source.',
  design: '\n\nYou are in Design Studio. Build UI designs with the design tools: frames, cards, buttons and text on a 2D canvas. Keep elements inside their frame, avoid overlaps, and keep text readable (contrast, size). Read a design before changing it and send the complete node list when writing.',
  datahub: '\n\nYou are in DataHub. Create, read and clean tabular datasets with the dataset tools. Never invent rows the user did not give you or that you did not derive from data you read.',
  finance: '\n\nYou are in Finance. Use the holdings tools to read and edit the user\'s portfolio. Prices and quantities come only from the user or from sources you read; never estimate a number. You give analysis, not personal investment advice.',
};

/** Tools for one studio mode, scoped to the authenticated user. */
export function buildStudioTools(db: Database, userId: string, mode: StudioMode): AgentTool[] {
  switch (mode) {
    case 'diagram': return diagramTools(db, userId);
    case 'design': return designTools(db, userId);
    case 'datahub': return datasetTools(db, userId);
    case 'finance': return financeTools(db, userId);
  }
}

function diagramTools(db: Database, userId: string): AgentTool[] {
  return [
    {
      describe: () => 'List diagrams',
      tool: tool(async () => {
        const rows = await db.query<{ id: string; title: string }>(`select id, title from public.diagrams where user_id = $1 order by updated_at desc limit 50`, [userId]);
        return rows.length ? rows.map((r) => `${r.id}: ${r.title}`).join('\n') : '(no diagrams)';
      }, { name: 'list_diagrams', description: "List the user's diagrams.", schema: z.object({}) }),
    },
    {
      describe: () => 'Read diagram',
      tool: tool(async ({ id: diagramId }) => {
        const [row] = await db.query<{ title: string; source: string }>(`select title, source from public.diagrams where user_id = $1 and id = $2`, [userId, diagramId]);
        return row ? `# ${row.title}\n${row.source}` : '[ERROR] No such diagram';
      }, { name: 'read_diagram', description: 'Read a diagram\'s Mermaid source.', schema: z.object({ id }) }),
    },
    {
      describe: (input) => `Create diagram ${String(input.title)}`,
      tool: tool(async ({ title, source }) => {
        const [row] = await db.query<{ id: string }>(`insert into public.diagrams (user_id, title, source) values ($1, $2, $3) returning id`, [userId, title, source]);
        return OK(`Created diagram ${row?.id}`);
      }, { name: 'create_diagram', description: 'Create a new Mermaid diagram.', schema: z.object({ title: z.string().trim().min(1).max(200), source: z.string().min(1).max(100_000) }) }),
    },
    {
      describe: () => 'Update diagram',
      tool: tool(async ({ id: diagramId, title, source }) => {
        const rows = await db.query(
          `update public.diagrams set title = coalesce($3, title), source = coalesce($4, source), updated_at = now() where user_id = $1 and id = $2 returning id`,
          [userId, diagramId, title ?? null, source ?? null]);
        return rows.length ? OK('Diagram updated') : '[ERROR] No such diagram';
      }, { name: 'update_diagram', description: 'Replace a diagram\'s title and/or full Mermaid source.', schema: z.object({ id, title: z.string().trim().min(1).max(200).optional(), source: z.string().min(1).max(100_000).optional() }) }),
    },
  ];
}

/** Reports layout problems the model can fix, mirroring (in small) desktop's layout verification. */
export function checkDesignLayout(nodes: ReadonlyArray<z.infer<typeof designNodeSchema>>): string[] {
  const problems: string[] = [];
  const ids = new Set<string>();
  for (const n of nodes) {
    if (ids.has(n.id)) problems.push(`Duplicate id "${n.id}"`);
    ids.add(n.id);
    if (n.kind === 'text' || n.kind === 'button') {
      const fits = n.label.length * 7 <= n.width * Math.max(1, Math.floor(n.height / 20));
      if (!fits) problems.push(`"${n.name}": label may overflow its ${n.width}x${n.height} box`);
    }
  }
  const frames = nodes.filter((n) => n.kind === 'frame');
  for (const n of nodes.filter((x) => x.kind !== 'frame')) {
    const parent = frames.find((f) => n.x >= f.x && n.y >= f.y && n.x < f.x + f.width && n.y < f.y + f.height);
    if (parent && (n.x + n.width > parent.x + parent.width || n.y + n.height > parent.y + parent.height)) problems.push(`"${n.name}" extends outside frame "${parent.name}"`);
  }
  const content = nodes.filter((n) => n.kind !== 'frame');
  for (let i = 0; i < content.length; i += 1) for (let j = i + 1; j < content.length; j += 1) {
    const a = content[i]!; const b = content[j]!;
    if (a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height) problems.push(`"${a.name}" overlaps "${b.name}"`);
  }
  return problems.slice(0, 30);
}

function designTools(db: Database, userId: string): AgentTool[] {
  const withReport = (nodes: Array<z.infer<typeof designNodeSchema>>, head: string): string => {
    const problems = checkDesignLayout(nodes);
    return problems.length ? `${head}\n[LAYOUT PROBLEMS]\n${problems.map((p) => `- ${p}`).join('\n')}\nFix these and write the design again.` : `${head}\n[LAYOUT OK]`;
  };
  return [
    {
      describe: () => 'List designs',
      tool: tool(async () => {
        const rows = await db.query<{ id: string; title: string }>(`select id, title from public.designs where user_id = $1 order by updated_at desc limit 50`, [userId]);
        return rows.length ? rows.map((r) => `${r.id}: ${r.title}`).join('\n') : '(no designs)';
      }, { name: 'list_designs', description: "List the user's designs.", schema: z.object({}) }),
    },
    {
      describe: () => 'Read design',
      tool: tool(async ({ id: designId }) => {
        const [row] = await db.query<{ title: string; nodes_json: unknown }>(`select title, nodes_json from public.designs where user_id = $1 and id = $2`, [userId, designId]);
        return row ? `# ${row.title}\n${JSON.stringify(row.nodes_json)}` : '[ERROR] No such design';
      }, { name: 'read_design', description: "Read a design's nodes as JSON.", schema: z.object({ id }) }),
    },
    {
      describe: (input) => `Create design ${String(input.title)}`,
      tool: tool(async ({ title, nodes }) => {
        const [row] = await db.query<{ id: string }>(`insert into public.designs (user_id, title, nodes_json) values ($1, $2, $3::jsonb) returning id`, [userId, title, JSON.stringify(nodes)]);
        return withReport(nodes, OK(`Created design ${row?.id}`));
      }, { name: 'create_design', description: 'Create a design from nodes (frame, card, button, text; x/y/width/height in pixels).', schema: z.object({ title: z.string().trim().min(1).max(200), nodes: z.array(designNodeSchema).max(500) }) }),
    },
    {
      describe: () => 'Update design',
      tool: tool(async ({ id: designId, title, nodes }) => {
        const rows = await db.query(
          `update public.designs set title = coalesce($3, title), nodes_json = coalesce($4::jsonb, nodes_json), updated_at = now() where user_id = $1 and id = $2 returning id`,
          [userId, designId, title ?? null, nodes ? JSON.stringify(nodes) : null]);
        if (!rows.length) return '[ERROR] No such design';
        return nodes ? withReport(nodes, OK('Design updated')) : OK('Design updated');
      }, { name: 'update_design', description: "Replace a design's title and/or its complete node list.", schema: z.object({ id, title: z.string().trim().min(1).max(200).optional(), nodes: z.array(designNodeSchema).max(500).optional() }) }),
    },
  ];
}

function datasetTools(db: Database, userId: string): AgentTool[] {
  const row = z.record(z.string(), z.string());
  return [
    {
      describe: () => 'List datasets',
      tool: tool(async () => {
        const rows = await db.query<{ id: string; name: string; n: number }>(`select id, name, jsonb_array_length(rows_json) as n from public.datasets where user_id = $1 order by updated_at desc limit 50`, [userId]);
        return rows.length ? rows.map((r) => `${r.id}: ${r.name} (${r.n} rows)`).join('\n') : '(no datasets)';
      }, { name: 'list_datasets', description: "List the user's datasets.", schema: z.object({}) }),
    },
    {
      describe: () => 'Read dataset',
      tool: tool(async ({ id: datasetId, limit }) => {
        const [r] = await db.query<{ name: string; columns_json: string[]; rows_json: Array<Record<string, string>> }>(`select name, columns_json, rows_json from public.datasets where user_id = $1 and id = $2`, [userId, datasetId]);
        if (!r) return '[ERROR] No such dataset';
        const shown = r.rows_json.slice(0, limit ?? 100);
        return `# ${r.name}\ncolumns: ${r.columns_json.join(', ')}\nrows: ${r.rows_json.length} (showing ${shown.length})\n${JSON.stringify(shown)}`;
      }, { name: 'read_dataset', description: 'Read a dataset: columns and rows.', schema: z.object({ id, limit: z.number().int().min(1).max(500).optional() }) }),
    },
    {
      describe: (input) => `Create dataset ${String(input.name)}`,
      tool: tool(async ({ name, columns, rows }) => {
        const [r] = await db.query<{ id: string }>(`insert into public.datasets (user_id, name, columns_json, rows_json) values ($1, $2, $3::jsonb, $4::jsonb) returning id`, [userId, name, JSON.stringify(columns), JSON.stringify(rows)]);
        return OK(`Created dataset ${r?.id}`);
      }, { name: 'create_dataset', description: 'Create a dataset with columns and rows (all values are strings).', schema: z.object({ name: z.string().trim().min(1).max(200), columns: z.array(z.string().min(1).max(120)).min(1).max(100), rows: z.array(row).max(5000) }) }),
    },
    {
      describe: () => 'Replace dataset rows',
      tool: tool(async ({ id: datasetId, columns, rows }) => {
        const rs = await db.query(
          `update public.datasets set columns_json = coalesce($3::jsonb, columns_json), rows_json = $4::jsonb, updated_at = now() where user_id = $1 and id = $2 returning id`,
          [userId, datasetId, columns ? JSON.stringify(columns) : null, JSON.stringify(rows)]);
        return rs.length ? OK(`Dataset now has ${rows.length} rows`) : '[ERROR] No such dataset';
      }, { name: 'update_dataset', description: "Replace a dataset's rows (and optionally columns). Send the complete row list.", schema: z.object({ id, columns: z.array(z.string().min(1).max(120)).min(1).max(100).optional(), rows: z.array(row).max(5000) }) }),
    },
  ];
}

function financeTools(db: Database, userId: string): AgentTool[] {
  const holding = z.object({
    symbol: z.string().trim().min(1).max(32), shares: z.number().finite().min(0), avgCost: z.number().finite().min(0),
    price: z.number().finite().min(0), currency: z.string().trim().length(3).default('USD'),
  });
  return [
    {
      describe: () => 'List holdings',
      tool: tool(async () => {
        const rows = await db.query<{ id: string; symbol: string; shares: number; avg_cost: number; price: number; currency: string }>(
          `select id, symbol, shares, avg_cost, price, currency from public.finance_holdings where user_id = $1 order by symbol`, [userId]);
        if (!rows.length) return '(no holdings)';
        return rows.map((r) => `${r.id}: ${r.symbol} ${r.shares} @ cost ${r.avg_cost}, price ${r.price} ${r.currency}, value ${(r.shares * r.price).toFixed(2)}`).join('\n');
      }, { name: 'list_holdings', description: "List the user's holdings with computed value.", schema: z.object({}) }),
    },
    {
      describe: (input) => `Add holding ${String(input.symbol)}`,
      tool: tool(async (h) => {
        const [r] = await db.query<{ id: string }>(
          `insert into public.finance_holdings (user_id, symbol, shares, avg_cost, price, currency) values ($1, $2, $3, $4, $5, $6) returning id`,
          [userId, h.symbol.toUpperCase(), h.shares, h.avgCost, h.price, h.currency.toUpperCase()]);
        return OK(`Added holding ${r?.id}`);
      }, { name: 'add_holding', description: 'Add a holding with numbers supplied by the user.', schema: holding }),
    },
    {
      describe: () => 'Update holding',
      tool: tool(async ({ id: holdingId, shares, avgCost, price }) => {
        const rows = await db.query(
          `update public.finance_holdings set shares = coalesce($3, shares), avg_cost = coalesce($4, avg_cost), price = coalesce($5, price), updated_at = now() where user_id = $1 and id = $2 returning id`,
          [userId, holdingId, shares ?? null, avgCost ?? null, price ?? null]);
        return rows.length ? OK('Holding updated') : '[ERROR] No such holding';
      }, { name: 'update_holding', description: 'Change shares, cost or price of a holding.', schema: z.object({ id, shares: z.number().finite().min(0).optional(), avgCost: z.number().finite().min(0).optional(), price: z.number().finite().min(0).optional() }) }),
    },
    {
      describe: () => 'Remove holding',
      approval: (input) => `Remove holding ${String(input.id)}`,
      tool: tool(async ({ id: holdingId }) => {
        const rows = await db.query(`delete from public.finance_holdings where user_id = $1 and id = $2 returning id`, [userId, holdingId]);
        return rows.length ? OK('Holding removed') : '[ERROR] No such holding';
      }, { name: 'remove_holding', description: 'Delete a holding.', schema: z.object({ id }) }),
    },
  ];
}
