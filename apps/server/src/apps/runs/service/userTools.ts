import { tool } from '@langchain/core/tools';
import { z } from 'zod';
import type { Database } from '../../../core/ports/database.js';
import type { AgentTool } from './agentLoop.js';

const SECRET_PATTERN = /(api[_-]?key|password|secret|token)\s*[:=]|sk-[A-Za-z0-9]{16,}/i;

/** Memory, skill and todo tools. Every query is scoped to the authenticated user in server code. */
export function buildUserTools(db: Database, userId: string, ask?: (question: string, options: readonly string[]) => Promise<string | null>): AgentTool[] {
  const tools: AgentTool[] = [
    {
      describe: () => 'List skills',
      tool: tool(async () => {
        const rows = await db.query<{ name: string; description: string }>(
          `select name, description from public.skills where user_id = $1 and enabled order by name limit 100`, [userId]);
        return rows.length ? rows.map((r) => `- ${r.name}: ${r.description}`).join('\n') : '(no skills saved)';
      }, { name: 'list_skills', description: "List the user's enabled skills (name and description).", schema: z.object({}) }),
    },
    {
      describe: (input) => `Use skill ${String(input.name)}`,
      tool: tool(async ({ name }) => {
        const [row] = await db.query<{ name: string; instructions: string }>(
          `select name, instructions from public.skills where user_id = $1 and enabled and lower(name) = lower($2)`, [userId, name]);
        return row ? `[Skill: ${row.name}]\n${row.instructions}` : `[ERROR] No enabled skill named "${name}". Call list_skills first.`;
      }, { name: 'use_skill', description: 'Load the full instructions of one skill, then follow them.', schema: z.object({ name: z.string().min(1).max(120) }) }),
    },
    {
      describe: () => 'Update task list',
      tool: tool(async ({ todos }) => todos.map((t) => `${t.status === 'done' ? '[x]' : t.status === 'doing' ? '[~]' : '[ ]'} ${t.text}`).join('\n') || '(empty list)', {
        name: 'update_todos',
        description: "Keep a short task list for multi-step work. Send the full list each time with each item's status.",
        schema: z.object({ todos: z.array(z.object({ text: z.string().min(1).max(200), status: z.enum(['todo', 'doing', 'done']) })).max(30) }),
      }),
    },
    {
      describe: (input) => `Remember: ${String(input.content).slice(0, 60)}`,
      tool: tool(async ({ content }) => {
        if (SECRET_PATTERN.test(content)) return '[ERROR] Refusing to store what looks like a secret.';
        const [count] = await db.query<{ n: string }>(`select count(*)::text as n from public.memories where user_id = $1`, [userId]);
        if (Number(count?.n ?? 0) >= 200) return '[ERROR] Memory is full (200 notes). Delete some first.';
        const [row] = await db.query<{ id: string }>(
          `insert into public.memories (user_id, content, scope) values ($1, $2, 'global') returning id`, [userId, content]);
        return `[OK] Saved memory ${row?.id}`;
      }, { name: 'save_memory', description: 'Save a short fact about the user or project to remember in future chats. Never store secrets.', schema: z.object({ content: z.string().trim().min(1).max(1000) }) }),
    },
    {
      describe: () => 'Read memories',
      tool: tool(async () => {
        const rows = await db.query<{ id: string; content: string }>(
          `select id, content from public.memories where user_id = $1 order by created_at desc limit 50`, [userId]);
        return rows.length ? rows.map((r) => `${r.id}: ${r.content}`).join('\n') : '(no memories)';
      }, { name: 'read_memory', description: 'List saved memories with their ids.', schema: z.object({}) }),
    },
    {
      describe: () => 'Delete memory',
      tool: tool(async ({ id }) => {
        const rows = await db.query(`delete from public.memories where user_id = $1 and id = $2 returning id`, [userId, id]);
        return rows.length ? '[OK] Deleted' : '[ERROR] No such memory';
      }, { name: 'delete_memory', description: 'Delete one memory by id.', schema: z.object({ id: z.uuid() }) }),
    },
  ];
  if (ask) {
    tools.push({
      describe: (input) => `Ask: ${String(input.question).slice(0, 70)}`,
      tool: tool(async ({ question, options }) => {
        const answer = await ask(question, options);
        return answer === null ? '[NO ANSWER] The user did not answer. Continue with your best assumption and say what you assumed.' : `The user chose: ${answer}`;
      }, {
        name: 'ask_multiple_choice',
        description: 'Ask the user to pick one of 2-6 options when a decision is theirs to make. Wait for the answer before continuing.',
        schema: z.object({ question: z.string().min(1).max(300), options: z.array(z.string().min(1).max(120)).min(2).max(6) }),
      }),
    });
  }
  return tools;
}
