import { describe, expect, it } from 'vitest';
import { PILOT_TASK_LABEL, runLiveTool, type LiveToolApi } from './liveToolRouter.js';
import { WORKSPACE_TASK_LABEL } from './types.js';

function fakeApi(fail = false) {
  const calls: unknown[][] = [];
  const api: LiveToolApi = {
    runVoiceAgentTask: async (task, options) => {
      calls.push(['workspace', task, options]);
      return '{"ok":true,"result":"done"}';
    },
    flexPilotCallTask: async (task, mode, app) => {
      calls.push(['pilot', task, mode, app]);
      if (fail) throw new Error("Error invoking remote method 'flex-pilot:call-task': Error: helper missing");
      return '{"ok":true,"status":"done"}';
    },
    flexPilotCallStop: async () => {
      calls.push(['stop']);
      return '{"ok":true}';
    },
  };
  return { api, calls };
}

describe('the live tool router', () => {
  it('sends a workspace task to the agent and a screen task to Flex Pilot', async () => {
    const { api, calls } = fakeApi();
    const work = runLiveTool(api, 'run_flexcrew_task', '{"task":"fix the test","new_session":true}');
    expect(work.label).toBe(WORKSPACE_TASK_LABEL);
    expect(await work.output).toBe('{"ok":true,"result":"done"}');
    const pilot = runLiveTool(api, 'flex_pilot', { task: 'open the File menu', app: 'Notes' });
    expect(pilot).toMatchObject({ label: PILOT_TASK_LABEL, transcript: 'Flex Pilot: open the File menu' });
    await pilot.output;
    expect(calls).toEqual([['workspace', 'fix the test', { newSession: true }], ['pilot', 'open the File menu', 'background', 'Notes']]);
  });

  it('stops Flex Pilot at once, without a busy label', async () => {
    const { api, calls } = fakeApi();
    const stop = runLiveTool(api, 'flex_pilot_stop', '');
    expect(stop.label).toBeNull();
    expect(await stop.output).toBe('{"ok":true}');
    expect(calls).toEqual([['stop']]);
  });

  it('answers a bad call with text and never reaches the host', async () => {
    const { api, calls } = fakeApi();
    expect(await runLiveTool(api, 'flex_pilot', { task: 'x', mode: 'drive' }).output).toBe('Error: mode must be one of background, guide, dry-run.');
    expect(await runLiveTool(api, 'delete_everything', {}).output).toBe('Error: unsupported tool "delete_everything".');
    expect(calls).toEqual([]);
  });

  it('turns a failed host call into text, so the model never stalls', async () => {
    const { api } = fakeApi(true);
    expect(await runLiveTool(api, 'flex_pilot', { task: 'x' }).output).toBe('Error: Flex Pilot failed — helper missing');
  });
});
