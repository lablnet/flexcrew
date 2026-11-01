import { describe, expect, it } from 'vitest';
import { FINISH_CHECK_PREFIX, changedWithoutChecking, decideFinishCheck, finishCheckSummary, isFinishCheckMessage, isWaitingForUser, type FinishCheckInput } from '../../../src/services/agent/finishCheck.js';
import { automaticMessageSummary, isAutomaticMessage } from '../../../src/services/agent/automaticMessages.js';

const base: FinishCheckInput = { enabled: true, isCodeChat: true, todos: [], toolCalls: [], turnMessage: 'add a login page', finalReply: 'Done.', planMode: false };
const todo = (content: string, status: 'pending' | 'in_progress' | 'completed' | 'cancelled') => ({ content, status });

describe('changedWithoutChecking', () => {
  it('is true only when nothing that could check the change ran after the last edit', () => {
    expect(changedWithoutChecking(['read_file', 'edit_file'])).toBe(true);
    expect(changedWithoutChecking(['edit_file', 'run_tests'])).toBe(false);
    expect(changedWithoutChecking(['run_tests', 'edit_file'])).toBe(true);
    expect(changedWithoutChecking(['edit_file', 'run_shell', 'write_file', 'read_file'])).toBe(true);
    expect(changedWithoutChecking(['write_file', 'web_browser'])).toBe(false);
    expect(changedWithoutChecking(['read_file', 'run_shell'])).toBe(false);
    expect(changedWithoutChecking([])).toBe(false);
  });
});

describe('decideFinishCheck', () => {
  it('says nothing when the turn left nothing open', () => {
    expect(decideFinishCheck(base)).toBeNull();
    expect(decideFinishCheck({ ...base, toolCalls: ['edit_file', 'typecheck'], todos: [todo('a', 'completed'), todo('b', 'cancelled')] })).toBeNull();
  });

  it('names the unfinished items of the task list', () => {
    const text = decideFinishCheck({ ...base, todos: [todo('Write the form', 'completed'), todo('Add  validation', 'in_progress'), todo('Write tests', 'pending')] })!;
    expect(isFinishCheckMessage(text)).toBe(true);
    expect(text).toContain('Your task list still has 2 unfinished items:\n- Add validation\n- Write tests');
    expect(text).not.toContain('Write the form');
    expect(text).not.toContain('ran nothing afterwards');
  });

  it('lists a bounded number of items', () => {
    const text = decideFinishCheck({ ...base, todos: Array.from({ length: 9 }, (_, index) => todo(`item ${index}`, 'pending')) })!;
    expect(text).toContain('- item 4\n- and 4 more');
    expect(text).not.toContain('item 5');
  });

  it('asks for a check after edits nothing verified', () => {
    const text = decideFinishCheck({ ...base, toolCalls: ['read_file', 'edit_file'] })!;
    expect(text).toContain('You changed files and ran nothing afterwards to check the change.');
    expect(text).not.toContain('task list');
  });

  it('asks for both in one message', () => {
    const text = decideFinishCheck({ ...base, toolCalls: ['write_file'], todos: [todo('Wire it up', 'pending')] })!;
    expect(text.match(/\[Finish check\]/g)).toHaveLength(1);
    expect(text).toContain('Your task list still has 1 unfinished item:');
    expect(text).toContain('ran nothing afterwards');
  });

  it('never follows its own message, so one check per message of the user', () => {
    const first = decideFinishCheck({ ...base, toolCalls: ['edit_file'] })!;
    expect(decideFinishCheck({ ...base, toolCalls: ['edit_file'], turnMessage: first })).toBeNull();
  });

  it('stays quiet when turned off, outside Code chats, in Plan mode, after a command, and when the agent asked a question', () => {
    const open = { ...base, toolCalls: ['edit_file'], todos: [todo('x', 'pending')] };
    expect(decideFinishCheck({ ...open, enabled: false })).toBeNull();
    expect(decideFinishCheck({ ...open, isCodeChat: false })).toBeNull();
    expect(decideFinishCheck({ ...open, planMode: true })).toBeNull();
    expect(decideFinishCheck({ ...open, turnMessage: '/compact' })).toBeNull();
    expect(decideFinishCheck({ ...open, turnMessage: '[Automatic design check] Run compare_to_design.' })).toBeNull();
    expect(decideFinishCheck({ ...open, finalReply: 'Which database should I use?  ' })).toBeNull();
    expect(decideFinishCheck({ ...open, finalReply: 'The CSV has markdown fences. I can remove them if you want.\n\nBefore you approve it, I would regenerate it from the current folder.' })).toBeNull();
    expect(decideFinishCheck({ ...open, finalReply: 'Let me know how you want to proceed.' })).toBeNull();
    expect(decideFinishCheck({ ...open, finalReply: 'Should I keep the old route?\n\n- Option A: keep\n- Option B: remove' })).toBeNull();
    expect(decideFinishCheck({ ...open, finalReply: 'Updated `foo?.bar` and saved the file.' })).not.toBeNull();
    expect(decideFinishCheck(open)).not.toBeNull();
  });
});

describe('isWaitingForUser', () => {
  it('recognizes questions, approval requests, and handoffs while ignoring code syntax', () => {
    expect(isWaitingForUser('Which option do you prefer?')).toBe(true);
    expect(isWaitingForUser('**Ready to proceed?**')).toBe(true);
    expect(isWaitingForUser('Please review the plan before I apply it.')).toBe(true);
    expect(isWaitingForUser('I can clean those up if you want.')).toBe(true);
    expect(isWaitingForUser('Done. Updated `const x = a ? b : c` and `http://localhost:3000?tab=1`.')).toBe(false);
    expect(isWaitingForUser('```ts\nconst ok = flag ? 1 : 2;\n```\nFinished refactoring.')).toBe(false);
  });
});

describe('how an automatic message is shown', () => {
  it('summarizes a finish check in one line', () => {
    expect(finishCheckSummary(decideFinishCheck({ ...base, todos: [todo('x', 'pending')] })!)).toBe('Finish check: asked the agent to finish its task list');
    expect(finishCheckSummary(decideFinishCheck({ ...base, toolCalls: ['edit_file'] })!)).toBe('Finish check: asked the agent to check its change');
    expect(finishCheckSummary(decideFinishCheck({ ...base, toolCalls: ['edit_file'], todos: [todo('x', 'pending')] })!)).toBe('Finish check: asked the agent to finish its task list and check its change');
  });

  it('tells messages the host sent from ones the user wrote', () => {
    expect(isAutomaticMessage(`${FINISH_CHECK_PREFIX} x`)).toBe(true);
    expect(isAutomaticMessage('[Background work finished]\nx')).toBe(true);
    expect(isAutomaticMessage('please do a finish check')).toBe(false);
    expect(automaticMessageSummary('hello')).toBeNull();
    expect(automaticMessageSummary('[Automatic design check] Run compare_to_design.')).toBe('Design check: asked the agent to compare the build with the design');
    expect(automaticMessageSummary('[Background work finished]\nSpecialist "A" (sub-1) finished.')).toBe('Background work finished: A');
  });
});
