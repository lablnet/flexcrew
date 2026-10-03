import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';

/**
 * The `design-compare` group of the Code workspace real-app test (`../test-code-workspace.mjs`).
 * `t` carries the harness helpers; `S` is the state groups share (chats, folders, the model fixture's script).
 */
export default async function designCompare(t) {
  const { S, evaluate, shot, step, toolResults, waitFor } = t;
  // ---- compare_to_design: a design screen against the running page ------------------------------------
  const root = (await evaluate('window.agentApi.getState()')).projectRoot;
  const packageDir = join(root, '.flexcrew', 'design-handoff', 'design-fixture');
  mkdirSync(packageDir, { recursive: true });
  const box = (id, fill) => ({ id, type: 'rectangle', x: 16, y: 16, width: 208, height: 112, fill });
  writeFileSync(join(packageDir, 'design.json'), JSON.stringify({ version: 1, name: 'Fixture', updatedAt: new Date().toISOString(), artboards: [{ id: 'a1', name: 'Home', width: 400, height: 300, background: '#ffffff', elements: [box('r1', '#0000ff')] }] }));
  // The "running build": the same screen, but the box is red instead of blue.
  const page = createServer((request, response) => {
    response.setHeader('Content-Type', 'text/html');
    response.end('<!doctype html><html><body style="margin:0;background:#ffffff"><div style="position:absolute;left:16px;top:16px;width:208px;height:112px;background:#ff0000"></div></body></html>');
  });
  await new Promise(resolve => page.listen(0, '127.0.0.1', resolve));
  const address = `http://localhost:${page.address().port}/home`;
  try {
    await evaluate(`window.agentApi.setPermissionMode('act')`);
    toolResults.length = 0;
    S.script = [{ tool: 'compare_to_design', args: { screen: 'Home', url: address } }, 'The box is the wrong colour.'];
    // The page on this computer is asked about; this stands in for the user's click on Allow once.
    await evaluate(`window.__designApprovals = []; window.__stopDesignApprovals = window.agentApi.onApprovalNeeded(request => { window.__designApprovals.push(request.type); window.agentApi.approve(request.id, 'once'); }); true`);
    await evaluate(`window.agentApi.sendMessage('check the build against the design')`);
    await waitFor(async () => !(await evaluate('window.agentApi.getState()')).processing && S.script.length === 0, 'The design check turn did not end', 60000);
    assert.ok((await evaluate('window.__designApprovals')).includes('web_browser'), 'Loading a page on this computer asks first');
    // The card (a message in the chat) carries the regions the user and the agent saw.
    const told = JSON.stringify((await evaluate('window.agentApi.getState()')).messages.map(message => message.content));
    assert.match(told, /design-compare/, `The chat holds the design check card: ${told.slice(0, 300)}`);
    assert.match(told, /#0000ff/, 'The regions name the design colour');
    assert.match(told, /#ff0000/, 'The regions name the build colour');
    await waitFor(() => evaluate(`!!document.querySelector('section[aria-label="Design check"] img[alt="Design"]') && !!document.querySelector('section[aria-label="Design check"] img[alt="Build"]')`), 'The design check card did not show both pictures', 15000);
    assert.ok(await evaluate(`document.querySelector('section[aria-label="Design check"] ul[aria-label="Differences"]')?.textContent.includes('#0000ff')`), 'The card lists the region with both colours');
    await evaluate(`[...document.querySelectorAll('section[aria-label="Design check"] button')].find(b => b.textContent.trim() === 'Slider').click()`);
    await waitFor(() => evaluate(`!!document.querySelector('section[aria-label="Design check"] input[type="range"]')`), 'The slider view did not open');
    await shot('design-compare');
    // The route is remembered beside the package, and the host serves only valid ids.
    assert.deepEqual(JSON.parse(readFileSync(join(packageDir, 'routes.json'), 'utf8')), { Home: '/home' });
    assert.equal(await evaluate(`window.agentApi.designComparePicture('../../etc/passwd', 'design')`), null);
    assert.equal(await evaluate(`window.agentApi.designComparePicture('0123456789abcdef', 'design')`), null);
    assert.equal(await evaluate(`window.agentApi.designComparePicture('0123456789abcdef', 'other')`), null);
    step('design check: compare_to_design renders the screen and the running page at one size, tells the agent where they differ, shows a card with both pictures and remembers the route');
  } finally {
    // The stand-in for the user's click must not stay behind: later groups expect to be asked.
    await evaluate(`window.__stopDesignApprovals?.(); window.__stopDesignApprovals = undefined; true`);
    await evaluate(`window.agentApi.setPermissionMode('ask')`);
    page.close();
  }
}
