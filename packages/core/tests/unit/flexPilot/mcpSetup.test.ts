import { describe, expect, it } from 'vitest';
import { mcpSetup, MCP_SERVER_NAME } from '../../../src/services/flexPilot/remote/mcpSetup.js';

describe('setting up an agent to use Flex Pilot over MCP', () => {
  it('gives the Claude Code line and the JSON entry for the same command', () => {
    const setup = mcpSetup({ command: 'flexcrew', args: ['pilot', 'mcp'] });
    expect(setup.claudeCode).toBe(`claude mcp add ${MCP_SERVER_NAME} -- flexcrew pilot mcp`);
    expect(JSON.parse(setup.json)).toEqual({ mcpServers: { 'flexcrew-pilot': { command: 'flexcrew', args: ['pilot', 'mcp'] } } });
  });

  it('quotes a word only when it needs it, for the shell of this computer', () => {
    const launch = { command: 'node', args: ["/Users/me/My Projects/flexcrew's/apps/cli/bin/flexcrew.js", 'pilot', 'mcp'] };
    expect(mcpSetup(launch).claudeCode).toBe(`claude mcp add flexcrew-pilot -- node '/Users/me/My Projects/flexcrew'\\''s/apps/cli/bin/flexcrew.js' pilot mcp`);
    expect(mcpSetup({ command: 'node', args: ['C:\\Users\\me\\My Projects\\flexcrew.js', 'pilot', 'mcp'] }, 'cmd').claudeCode).toBe('claude mcp add flexcrew-pilot -- node "C:\\Users\\me\\My Projects\\flexcrew.js" pilot mcp');
    // The JSON takes the path as it is: no shell reads it.
    expect(JSON.parse(mcpSetup(launch).json).mcpServers['flexcrew-pilot'].args[0]).toBe(launch.args[0]);
  });
});
