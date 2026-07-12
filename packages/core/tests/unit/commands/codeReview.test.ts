import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { CodeReviewCommand } from '../../../src/commands/codeReview.js';
import { REVIEW_FINDINGS_CARD, parseChatCard } from '../../../src/services/cards/chatCards.js';
import { parseReviewFindings } from '../../../src/services/review/findings.js';
import { ReportFindingsTool } from '../../../src/tools/review/reportFindings.js';

describe('/code-review', () => {
  let root: string;
  let replies: string[];
  let prompts: string[];
  let invoked: string[];
  beforeEach(() => {
    root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'flexcrew-review-')));
    fs.writeFileSync(path.join(root, 'a.ts'), 'export const a = 2;\n');
    replies = [];
    prompts = [];
    invoked = [];
  });
  afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

  const agent = (snapshots = [{ id: '1', label: 'x', createdAt: '2026-11-25T10:00:00Z', files: { 'a.ts': 'export const a = 1;\n' }, missingFiles: [] }]) => ({
    config: { projectRoot: root },
    workspace: { root },
    editSnapshots: { all: () => snapshots },
    askSideQuestion: async (prompt: string) => { prompts.push(prompt); return replies.shift() ?? '[]'; },
    invoke: async (prompt: string) => { invoked.push(prompt); },
    saveHistory: () => {},
  });
  const run = (args: string[], ui: Record<string, unknown> = {}, instance = agent()) =>
    new CodeReviewCommand().execute({ agent: instance, ui, args, rawInput: '/code-review' });

  it('reviews the chat\'s changes, verifies the findings and lists those that hold', async () => {
    replies = [
      '[{"file":"a.ts","line":1,"severity":"high","summary":"Wrong constant.","failureScenario":"a is 2, callers expect 1"},{"file":"a.ts","line":1,"severity":"low","summary":"Imagined problem."}]',
      '["F1"]',
    ];
    const text = await run([]);
    expect(prompts).toHaveLength(2);
    expect(prompts[0]).toContain('-export const a = 1;');
    expect(prompts[0]).toContain('+export const a = 2;');
    expect(prompts[1]).toContain('"F2"');
    expect(text).toContain('1 finding in the changes in this chat:');
    expect(text).toContain('F1 [high] a.ts:1');
    expect(text).not.toContain('Imagined problem');
  });

  it('returns a card for hosts that draw cards', async () => {
    replies = ['[{"file":"a.ts","line":1,"severity":"medium","summary":"Wrong constant."}]', '["F1"]'];
    const block = await run([], { supportsCards: true });
    const card = parseChatCard('flexcrew-card', block.split('\n').slice(1, -1).join('\n'));
    expect(card?.type).toBe(REVIEW_FINDINGS_CARD);
    expect(parseReviewFindings(card!.data)!.findings.map(f => f.summary)).toEqual(['Wrong constant.']);
  });

  it('skips the second pass when nothing was found, and says so when nothing changed', async () => {
    replies = ['[]'];
    expect(await run([])).toBe('No problems found in the changes in this chat.');
    expect(prompts).toHaveLength(1);
    prompts = [];
    expect(await run([], {}, agent([]))).toMatch(/Nothing to review/);
    expect(prompts).toEqual([]);
  });

  it('--fix hands the verified findings to the agent as a normal turn', async () => {
    replies = ['[{"file":"a.ts","line":1,"severity":"high","summary":"Wrong constant."}]', '["F1"]'];
    const shown: string[] = [];
    expect(await run(['--fix'], { appendHistory: (text: string) => shown.push(text) })).toBe('');
    expect(shown[0]).toContain('F1 [high] a.ts:1');
    expect(invoked).toHaveLength(1);
    expect(invoked[0]).toContain('a.ts:1 (high): Wrong constant.');
  });

  it('rejects a pull request argument that is not a number, and survives an unreadable model reply', async () => {
    expect(await run(['; rm -rf /'])).toMatch(/Usage/);
    expect(await run(['12abc'])).toMatch(/Usage/);
    replies = ['I could not decide.'];
    expect(await run([])).toBe('No problems found in the changes in this chat.');
  });
});

describe('report_findings', () => {
  it('returns the findings as a list and as a card, cleaned and ordered', async () => {
    const result = String(await new ReportFindingsTool().invoke({
      target: 'the login change',
      findings: [
        { file: 'b.ts', line: 3, severity: 'low', summary: 'Minor.' },
        { file: '../outside.ts', line: 1, severity: 'high', summary: 'Dropped.' },
        { file: 'a.ts', line: 9, severity: 'high', summary: 'Crash on empty input.', failureScenario: 'items = [] -> items[0].id throws' },
      ],
    }));
    expect(result).toContain('2 findings in the login change:');
    expect(result.indexOf('a.ts:9')).toBeLessThan(result.indexOf('b.ts:3'));
    expect(result).not.toContain('outside.ts');
    const block = result.slice(result.indexOf('```flexcrew-card'));
    const card = parseChatCard('flexcrew-card', block.split('\n').slice(1, -1).join('\n'));
    expect(parseReviewFindings(card!.data)!.findings).toHaveLength(2);
  });

  it('reports an empty review', async () => {
    expect(String(await new ReportFindingsTool().invoke({ findings: [] }))).toContain('No problems found in the changes.');
  });
});
