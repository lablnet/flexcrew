import assert from 'node:assert/strict';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * The `tools-on-demand` group of the Code workspace real-app test (`../test-code-workspace.mjs`).
 * `t` carries the harness helpers; `S` is the state groups share (chats, folders, the model fixture's script).
 *
 * A real stdio connector with 14 tools is added. The model must be shown their
 * names only, load one with `load_tools`, and then be able to call it in the same turn.
 */
export default async function toolsOnDemand(t) {
  const { S, evaluate, home, idle, requestTools, setLimits, showCodeChat, step, systemPrompts, toolResults, waitFor } = t;
  await showCodeChat(S.codeChat);
  // The connector is added for the user (the test's own throwaway home), where every chat finds it.
  const configFile = join(home, 'mcp.json');
  const server = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'many-tools-mcp.mjs');
  mkdirSync(dirname(configFile), { recursive: true });
  writeFileSync(configFile, JSON.stringify({ mcpServers: { 'many-tools': { command: 'node', args: [server] } } }));
  const connectorTools = names => names.filter(name => name.includes('fixture_tool_'));
  // Requests of the agent itself; side requests (a title, a suggestion) carry no tools.
  const sent = () => requestTools.filter(names => names.length > 0);
  const say = async text => { await evaluate(`window.agentApi.sendMessage(${JSON.stringify(text)})`); await idle(); };
  try {
    S.script = [];
    await say('/reload-plugins');
    // The connector is up when a request carries its tools, by name or in full.
    requestTools.length = 0;
    systemPrompts.length = 0;
    S.script = ['Ready.'];
    await say('which tools do you have?');
    await waitFor(async () => systemPrompts.some(text => text.includes('fixture_tool_')) || sent().some(names => connectorTools(names).length > 0), 'The fixture connector did not start');
    const catalog = systemPrompts.find(text => text.includes('## Tools you can load'));
    assert.ok(catalog, 'With 14 connector tools the model must get the list of tools it can load');
    const listed = catalog.split('\n').filter(line => /^- .*fixture_tool_\d+: Fixture tool number \d+\.$/.test(line));
    assert.equal(listed.length, 14, 'Every connector tool must be listed by name with one line');
    assert.deepEqual(connectorTools(sent().at(-1)), [], 'No connector tool may be sent in full before it is loaded');
    assert.ok(sent().at(-1).includes('load_tools') && sent().at(-1).includes('read_file'), 'Built-in tools and load_tools must be sent as usual');

    // Load one and use it, in one turn.
    const wanted = /^- (\S*fixture_tool_3): /m.exec(catalog)[1];
    requestTools.length = 0;
    const before = toolResults.length;
    S.script = [{ tool: 'load_tools', args: { names: [wanted, 'run_shell'] } }, { tool: wanted, args: { id: '42' } }, 'It ran.'];
    await say('use tool 3 with id 42');
    const results = toolResults.slice(before).join('\n');
    assert.ok(results.includes(`[OK] Loaded: ${wanted}.`), 'load_tools must confirm the tool it loaded');
    assert.ok(results.includes('Not a tool you can load: run_shell'), 'A built-in tool cannot be "loaded"');
    assert.ok(results.includes('fixture_tool_3 ran with 42'), 'The loaded connector tool must really run');
    assert.deepEqual(connectorTools(sent()[0]), [], 'The first request of the turn must not carry the connector tool');
    assert.deepEqual(connectorTools(sent()[1]), [wanted], 'After loading, exactly that tool must be sent');

    // It stays loaded for the chat.
    requestTools.length = 0;
    S.script = ['Still here.'];
    await say('anything else?');
    assert.deepEqual(connectorTools(sent()[0]), [wanted], 'A loaded tool must stay loaded for the next turn');

    // Turned off in Settings: every tool is sent in full again and the loader is gone.
    await setLimits({ toolsOnDemand: false });
    requestTools.length = 0;
    S.script = ['All of them.'];
    await say('and now?');
    assert.equal(connectorTools(sent().at(-1)).length, 14, 'With the setting off every connector tool must be sent');
    assert.ok(!sent().at(-1).includes('load_tools'), 'With the setting off there is nothing to load');
  } finally {
    // Leave the connectors and the settings as they were found.
    rmSync(configFile, { force: true });
    await setLimits({ toolsOnDemand: true });
    S.script = [];
    await say('/reload-plugins');
  }
  step('tools on demand: 14 connector tools are listed by name only, load_tools brings one in and it runs in the same turn, it stays loaded, and the setting turns it off');
}
