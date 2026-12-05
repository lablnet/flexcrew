import { describe, expect, it } from 'vitest';
import { CALL_PILOT_MODES, LIVE_TOOLS, geminiDeclaration, jsonSchemaTool, parseLiveToolCall } from '../../../src/services/voice/liveTools.js';
import { buildVoiceSystemPrompt } from '../../../src/prompts/voice/callPrompt.js';

describe('live voice tools', () => {
  it('offers the workspace task, Flex Pilot and its stop, in both providers\' schemas', () => {
    expect(LIVE_TOOLS.map((t) => t.name)).toEqual(['run_flexcrew_task', 'flex_pilot', 'flex_pilot_stop']);
    const pilot = LIVE_TOOLS[1];
    expect(jsonSchemaTool(pilot)).toMatchObject({
      type: 'function',
      name: 'flex_pilot',
      parameters: { type: 'object', required: ['task'], properties: { mode: { type: 'string', enum: [...CALL_PILOT_MODES] }, app: { type: 'string' } } },
    });
    expect(geminiDeclaration(pilot)).toMatchObject({ name: 'flex_pilot', parameters: { type: 'OBJECT', properties: { task: { type: 'STRING' }, mode: { enum: [...CALL_PILOT_MODES] } } } });
    expect(geminiDeclaration(LIVE_TOOLS[0]).parameters.properties.new_session).toMatchObject({ type: 'BOOLEAN' });
    expect(jsonSchemaTool(LIVE_TOOLS[2]).parameters).toEqual({ type: 'object', properties: {}, required: [] });
  });

  it('never lets a call ask for Drive or give consent', () => {
    expect(CALL_PILOT_MODES).not.toContain('drive');
    expect(parseLiveToolCall('flex_pilot', { task: 'open mail', mode: 'drive', driveConsent: true })).toEqual({ tool: 'invalid', error: 'mode must be one of background, guide, dry-run' });
    expect(parseLiveToolCall('flex_pilot', '{"task":"open mail","driveConsent":true}')).toEqual({ tool: 'pilot', task: 'open mail', mode: 'background', app: null });
  });

  it('reads arguments as a JSON string or an object, and checks each field', () => {
    expect(parseLiveToolCall('flex_pilot', { task: ' open the File menu ', app: ' Notes ', mode: 'guide' })).toEqual({ tool: 'pilot', task: 'open the File menu', mode: 'guide', app: 'Notes' });
    expect(parseLiveToolCall('flex_pilot', { task: '' })).toEqual({ tool: 'invalid', error: 'empty task' });
    expect(parseLiveToolCall('flex_pilot', { task: 'x'.repeat(4001) }).tool).toBe('invalid');
    expect(parseLiveToolCall('flex_pilot', { task: 'x', app: 'a'.repeat(201) }).tool).toBe('invalid');
    expect(parseLiveToolCall('flex_pilot', { task: 'x', app: 7 })).toEqual({ tool: 'pilot', task: 'x', mode: 'background', app: null });
    expect(parseLiveToolCall('flex_pilot', 'not json')).toEqual({ tool: 'invalid', error: 'the arguments are not a JSON object' });
    expect(parseLiveToolCall('flex_pilot', '[1]').tool).toBe('invalid');
    expect(parseLiveToolCall('flex_pilot_stop', '')).toEqual({ tool: 'pilot-stop' });
    expect(parseLiveToolCall('run_flexcrew_task', '{"task":"fix it","new_session":true}')).toEqual({ tool: 'workspace', task: 'fix it', newSession: true });
    expect(parseLiveToolCall('run_flexcrew_task', { task: 'fix it', new_session: 'yes' })).toEqual({ tool: 'workspace', task: 'fix it', newSession: false });
    expect(parseLiveToolCall('rm_rf', {})).toEqual({ tool: 'invalid', error: 'unsupported tool "rm_rf"' });
  });

  it('tells the live model when to use Flex Pilot and how to stop it', () => {
    const prompt = buildVoiceSystemPrompt({ mode: 'build', hasAgentToolBridge: true, hasScreenShare: false, hasCamera: false });
    expect(prompt).toContain('flex_pilot');
    expect(prompt).toContain('flex_pilot_stop');
  });
});
