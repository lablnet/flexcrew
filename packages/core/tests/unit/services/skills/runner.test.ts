import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { shellQuote, SkillRunner } from '../../../../src/services/skills/SkillRunner.js';
import { needsHandoffApproval, withSkillPreamble } from '../../../../src/services/agent/delegation.js';
import type { CommandResult } from '../../../../src/types/execution.js';
import type { SkillMeta } from '../../../../src/types/skill.js';

describe('shellQuote', () => {
  it('neutralises quotes and shell metacharacters', () => {
    expect(shellQuote("a'b; rm -rf /")).toBe(`'a'\\''b; rm -rf /'`);
  });
});

describe('SkillRunner', () => {
  let root: string;
  let skill: SkillMeta;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'flexcrew-runner-'));
    const dir = path.join(root, 'skills', 'demo');
    fs.mkdirSync(path.join(dir, 'scripts'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'SKILL.md'), '---\ndescription: d\n---\nx');
    fs.writeFileSync(path.join(dir, 'scripts', 'run.py'), 'print(1)');
    fs.writeFileSync(path.join(dir, 'notes.txt'), 'n');
    fs.writeFileSync(path.join(root, 'outside.py'), 'print(2)');
    skill = { name: 'demo', path: path.join(dir, 'SKILL.md'), description: 'd' };
  });
  afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

  const ok = (over: Partial<CommandResult> = {}): CommandResult => ({
    exitCode: 0, stdout: 'done', stderr: '', tier: 'vm', ...over,
  });
  const workspace = () => path.join(root, 'ws');

  it('runs the script in the VM with quoted args, env and an artifact manifest', async () => {
    fs.mkdirSync(workspace(), { recursive: true });
    const execute = vi.fn(async (command: string) => {
      const outDir = /FLEXCREW_OUTPUT_DIR='([^']+)'/.exec(command)![1];
      fs.writeFileSync(path.join(outDir, 'page-1.png'), 'png');
      return ok();
    });
    const runner = new SkillRunner(execute, async () => true, () => 'run1');

    const result = await runner.run({ skill, script: 'scripts/run.py', args: ["it's.docx"], workspaceRoot: workspace() });

    expect(result).toMatchObject({ ok: true, exitCode: 0, tier: 'vm' });
    const command = execute.mock.calls[0][0];
    expect(command).toContain('python3');
    expect(command).toContain(`'it'\\''s.docx'`);
    expect(command).toContain('FLEXCREW_NETWORK=off');
    expect(execute.mock.calls[0][1]).toBe(workspace());
    if (result.ok) {
      expect(result.artifacts).toEqual([
        { path: '.flexcrew/skill-runs/run1/page-1.png', bytes: 3, mime: 'image/png', purpose: 'final' },
      ]);
    }
  });

  it('rejects traversal, unsupported types and missing scripts without executing', async () => {
    const execute = vi.fn(async () => ok());
    const runner = new SkillRunner(execute, async () => true);
    for (const script of ['../../outside.py', 'notes.txt', 'scripts/missing.py']) {
      expect(await runner.run({ skill, script, workspaceRoot: workspace() })).toMatchObject({ ok: false });
    }
    expect(execute).not.toHaveBeenCalled();
  });

  it('requires approval for network skills and blocks when refused', async () => {
    fs.mkdirSync(workspace(), { recursive: true });
    const execute = vi.fn(async () => ok());
    const networked = { ...skill, network: true };

    const denied = await new SkillRunner(execute, async () => false).run({
      skill: networked, script: 'scripts/run.py', workspaceRoot: workspace(),
    });
    expect(denied).toMatchObject({ ok: false });
    expect(execute).not.toHaveBeenCalled();

    const approved = await new SkillRunner(execute, async () => true).run({
      skill: networked, script: 'scripts/run.py', workspaceRoot: workspace(),
    });
    expect(approved.ok).toBe(true);
    expect(execute.mock.calls[0][0]).toContain('FLEXCREW_NETWORK=approved');
  });

  it('reports VM unavailability instead of running elsewhere', async () => {
    fs.mkdirSync(workspace(), { recursive: true });
    const runner = new SkillRunner(
      async () => ok({ exitCode: 1, stderr: '[VM UNAVAILABLE]', tier: 'vm-unavailable' }),
      async () => true,
    );
    expect(await runner.run({ skill, script: 'scripts/run.py', workspaceRoot: workspace() })).toEqual({
      ok: false,
      error: '[VM UNAVAILABLE]',
    });
  });
});

describe('delegation helpers', () => {
  it('requires approval only when escalating privilege', () => {
    expect(needsHandoffApproval('chat', 'cowork')).toBe(true);
    expect(needsHandoffApproval('cowork', 'coding')).toBe(true);
    expect(needsHandoffApproval('coding', 'cowork')).toBe(false);
    expect(needsHandoffApproval('cowork', 'review')).toBe(false);
  });

  it('prefixes a skill-loading instruction only when skills are requested', () => {
    expect(withSkillPreamble('task')).toBe('task');
    expect(withSkillPreamble('task', ['docx'])).toContain('use_skill for: docx');
  });
});

