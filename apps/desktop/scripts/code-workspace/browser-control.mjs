import assert from 'node:assert/strict';
import { createServer } from 'node:http';

/**
 * The `browser-control` group of the Code workspace real-app test (`../test-code-workspace.mjs`): who controls the
 * browser page during a turn, through the bar the user sees and the layer above the page.
 * `t` carries the harness helpers; `S` is the state groups share (chats, folders, the model fixture's script).
 */
export default async function browserControl(t) {
  const { S, api, evaluate, idle, openInPanel, shot, showCodeChat, step, toolResults, waitFor } = t;
  const page = createServer((request, response) => {
    response.setHeader('Content-Type', 'text/html');
    response.end('<!doctype html><title>Shop</title><body style="margin:0;height:2000px;background:#fff"><button id="buy" style="position:absolute;left:60px;top:60px;width:140px;height:40px" onclick="this.textContent = \'Bought \' + (window.n = (window.n || 0) + 1)">Buy</button></body>');
  });
  await new Promise(resolve => page.listen(0, '127.0.0.1', resolve));
  const address = `http://localhost:${page.address().port}/`;
  const PANE = 'aside[aria-label="Docked panes"] section[aria-label="Browser"]';
  const bar = () => evaluate(`document.querySelector('${PANE} [role="status"]')?.innerText ?? ''`);
  const press = label => evaluate(`(() => { const b = [...document.querySelectorAll('${PANE} button')].find(b => b.textContent.trim() === ${JSON.stringify(label)}); if (!b) return false; b.click(); return true; })()`);
  const browserState = () => api('dataHubBrowserState', S.codeChat);
  const views = () => S.win.contentView.children.filter(view => view.webContents && !view.webContents.isDestroyed());
  const overlay = () => views().find(view => view.webContents.getURL().startsWith('data:text/html'));
  const shop = () => views().find(view => view.webContents.getURL().startsWith(address));
  const bought = () => shop().webContents.executeJavaScript('document.getElementById("buy").textContent');
  const height = () => shop().getBounds().height;
  try {
    await showCodeChat(S.codeChat);
    await openInPanel('Browser');
    await waitFor(() => evaluate(`!!document.querySelector('${PANE}')`), 'The browser pane did not open');
    await api('dataHubBrowserOpen', S.codeChat, address);
    await waitFor(async () => !!shop() && /not using this page/.test(await bar()), 'With no turn the bar did not say the user is browsing');
    assert.equal(overlay(), undefined, 'Nothing covers the page while the user browses');
    const pageHeight = height();

    // Loading a page on this computer is asked about; this stands in for the user's click on Allow once.
    await evaluate(`window.__stopBrowserApprovals = window.agentApi.onApprovalNeeded(request => { window.agentApi.approve(request.id, 'once'); }); true`);
    toolResults.length = 0;
    // Sending resolves only when the turn ends, so these turns are started without waiting for them.
    S.script = [
      { tool: 'web_browser', args: { action: 'open', url: address } },
      { tool: 'web_browser', args: { action: 'click', selector: '#buy' } },
      { tool: 'web_browser', args: { action: 'wait', milliseconds: 4000 } },
      { tool: 'web_browser', args: { action: 'click', selector: '#buy' } },
      { tool: 'web_browser', args: { action: 'click', selector: '#buy' } },
      'Bought it.',
    ];
    await evaluate(`void window.agentApi.sendMessage('buy it'); true`);
    await waitFor(async () => /agent is using this page/i.test(await bar()) && /Take control/.test(await bar()), 'The bar did not say the agent has control', 30000);
    await waitFor(async () => !!overlay() && (await bought()) === 'Bought 1', 'The agent did not click under the layer', 30000);
    assert.equal(height(), pageHeight, 'The page keeps its size when control changes');
    assert.equal(await evaluate(`document.querySelector('${PANE} input')?.disabled`), true, 'The address box waits for Take control');
    await shot('browser-agent-control');

    // Pressed while the agent's wait runs: pressed before it starts, the wait itself would be held.
    await waitFor(() => S.script.length === 3, 'The agent did not start waiting', 15000);
    await new Promise(resolve => setTimeout(resolve, 1000));
    assert.ok(await press('Take control'), 'The bar offers Take control');
    await waitFor(async () => /You have control/.test(await bar()) && !overlay(), 'Take control did not free the page');
    assert.equal(await evaluate(`document.querySelector('${PANE} input')?.disabled`), false);
    await shot('browser-user-control');
    // The wait runs out; the next click must wait for the user and not touch the page.
    await waitFor(() => S.script.length === 2, 'The agent did not reach its next click', 15000);
    await new Promise(resolve => setTimeout(resolve, 700));
    assert.equal(await bought(), 'Bought 1', 'The agent waits while the user has control');
    assert.equal((await browserState()).controller, 'user');

    assert.ok(await press('Give back control'), 'The bar offers Give back control');
    await idle();
    assert.equal(await bought(), 'Bought 2', 'The held click is not repeated; the one after it runs');
    assert.match(JSON.stringify(toolResults), /NOT performed/, 'The agent is told the held click did not happen');
    await waitFor(async () => /not using this page/.test(await bar()) && !overlay(), 'The end of the turn did not free the page');

    // Stop leaves nothing paused: the next message can use the page at once.
    S.script = [{ tool: 'web_browser', args: { action: 'wait', milliseconds: 8000 } }, 'Done.'];
    await evaluate(`void window.agentApi.sendMessage('wait there'); true`);
    await waitFor(() => !!overlay(), 'The agent did not take the page', 15000);
    await evaluate('window.agentApi.interrupt()');
    await idle();
    const stopped = await browserState();
    assert.deepEqual([stopped.controller, stopped.paused, stopped.error ?? null], ['none', false, null], 'Stop frees the page');
    S.script = [{ tool: 'web_browser', args: { action: 'click', selector: '#buy' } }, 'Again.'];
    await evaluate(`void window.agentApi.sendMessage('once more'); true`);
    await waitFor(async () => (await bought()) === 'Bought 3', 'The message after Stop could not use the page', 20000);
    await idle();
    step('browser control: the agent holds the page for its turn, the user takes and gives back control from the bar, a held click is not repeated, and Stop leaves nothing paused');
  } finally {
    S.script = [];
    await evaluate(`window.__stopBrowserApprovals?.(); window.__stopBrowserApprovals = undefined; true`);
    page.close();
  }
}
