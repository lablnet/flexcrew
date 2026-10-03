import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

/**
 * The `race` group of the Code workspace real-app test (`../test-code-workspace.mjs`).
 * `t` carries the harness helpers; `S` is the state groups share (chats, folders, the model fixture's script).
 */
export default async function race(t) {
  const { S, activity, api, endpoint, evaluate, idle, openChat, requestModels, setLimits, step, waitFor } = t;
  // ---- Model race: one chat per model, each with its own model and worktree ---------------------
  await evaluate(`window.agentApi.setCodeWorkspace(${JSON.stringify(S.repoProject)})`);
  await evaluate(`(async()=>{const s=await window.agentApi.getSettings();await window.agentApi.saveProvider({id:'compatible',model:'fixture-chat',endpoint:${JSON.stringify(endpoint)},apiKey:'local-fixture-key',sessionOnly:true,enabledModels:['fixture-chat','fixture-b'],revision:s.revision,makeDefault:true});return true;})()`);
  await setLimits({ maxRunningSessions: 1 });
  const raceModels = ['compatible:fixture-chat', 'compatible:fixture-b'];
  const raceChoices = await api('raceOptions');
  assert.deepEqual(raceChoices.models.map(m => m.id), raceModels, 'Both enabled models can race');
  assert.equal(raceChoices.problem, undefined);
  assert.ok(await evaluate(`window.agentApi.startRace(${JSON.stringify({ models: raceModels, prompt: 'add a file' })}).then(() => false, e => /Maximum running chats/.test(e.message))`), 'A race over the running-chat cap must not start');
  await setLimits({ maxRunningSessions: 3 });
  requestModels.length = 0;
  S.script = [];
  S.reply = 'Done by this model.';
  const raced = await api('startRace', { models: raceModels, prompt: 'add a file' });
  assert.equal(raced.group.candidates.length, 2);
  await waitFor(async () => (await activity()).running.length === 0, 'The race candidates did not finish', 30000);
  await idle();
  assert.ok(requestModels.includes('fixture-chat') && requestModels.includes('fixture-b'), `Each candidate must call its own model: ${[...new Set(requestModels)]}`);
  for (const candidate of raced.group.candidates) {
    await openChat(candidate.sessionName);
    const candidateState = await evaluate('window.agentApi.getState()');
    assert.equal(candidateState.model, candidate.model, 'A candidate keeps its own model when reopened');
    assert.equal(candidateState.worktree.enabled, true, 'Each candidate works in its own worktree');
  }
  assert.equal((await evaluate('window.agentApi.getSettings()')).providers.find(p => p.id === 'compatible').model, 'fixture-chat', 'A race must not change the default model');
  let raceReport = await api('raceReport', raced.group.id);
  assert.deepEqual(raceReport.candidates.map(c => c.state), ['finished', 'finished']);
  [S.keptChat, S.otherChat] = raced.group.candidates.map(c => c.sessionName);
  await api('keepRaceCandidate', raced.group.id, S.keptChat);
  raceReport = await api('raceReport', raced.group.id);
  assert.deepEqual(raceReport.candidates.map(c => c.kept), [true, false]);
  const afterKeep = await api('listSessions');
  assert.equal(afterKeep.find(chat => chat.name === S.otherChat).archived, true, 'Keeping one archives the others');
  assert.ok(!afterKeep.find(chat => chat.name === S.keptChat).archived, 'The kept chat stays');
  assert.equal(existsSync(join(S.repoProject, '.flexcrew', 'worktrees')), true, 'Archiving deletes nothing at that moment');
  step('race: one chat per model with its own model and worktree, the cap is respected, the default model is untouched, keep archives the rest');
}
