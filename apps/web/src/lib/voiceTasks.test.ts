import { describe, expect, it } from 'vitest';
import { functionResultMessages, noticeMessages, parseFunctionCall, taskFrom } from './voiceTasks.js';

describe('voice function calls', () => {
  const event = { type: 'response.function_call_arguments.done', call_id: 'c1', name: 'run_flexcrew_task', arguments: '{"task":"  Summarize the report  "}' };
  it('reads a finished call and its task', () => {
    const call = parseFunctionCall(event)!;
    expect(call).toMatchObject({ callId: 'c1', name: 'run_flexcrew_task' });
    expect(taskFrom(call)).toBe('Summarize the report');
  });
  it('ignores other events, bad JSON and other functions', () => {
    expect(parseFunctionCall({ type: 'response.audio.done' })).toBeNull();
    expect(parseFunctionCall({ ...event, arguments: '{nope' })).toBeNull();
    expect(parseFunctionCall({ ...event, arguments: '[1]' })).toBeNull();
    expect(taskFrom({ callId: 'c', name: 'other', args: { task: 'x' } })).toBeNull();
    expect(taskFrom({ callId: 'c', name: 'run_flexcrew_task', args: { task: '  ' } })).toBeNull();
  });
  it('builds the messages that answer a call and announce a notice', () => {
    expect(functionResultMessages('c1', 'ok').map((m) => JSON.parse(m).type)).toEqual(['conversation.item.create', 'response.create']);
    const notice = JSON.parse(noticeMessages('Task done')[0]!);
    expect(notice.item.content[0].text).toContain('not spoken by the user');
  });
});
