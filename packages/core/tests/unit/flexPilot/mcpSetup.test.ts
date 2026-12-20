import { describe, expect, it } from 'vitest';
import { mcpSetup, MCP_SERVER_NAME } from '../../../src/services/flexPilot/remote/mcpSetup.js';

const env = { ELECTRON_RUN_AS_NODE: '1' };

describe('setting up an agent or a terminal to use Flex Pilot', () => {
  it('gives the Claude Code line, the JSON entry and an alias for the same command', () => {
    const setup = mcpSetup({ command: '/Applications/FlexCrew.app/Contents/MacOS/FlexCrew', args: ['/Applications/FlexCrew.app/Contents/Resources/app.asar/out/main/pilotCli.js'], env });
    expect(setup.claudeCode).toBe(`claude mcp add -e ELECTRON_RUN_AS_NODE=1 ${MCP_SERVER_NAME} -- /Applications/FlexCrew.app/Contents/MacOS/FlexCrew /Applications/FlexCrew.app/Contents/Resources/app.asar/out/main/pilotCli.js mcp`);
    expect(JSON.parse(setup.json)).toEqual({
      mcpServers: { 'flexcrew-pilot': { command: '/Applications/FlexCrew.app/Contents/MacOS/FlexCrew', args: ['/Applications/FlexCrew.app/Contents/Resources/app.asar/out/main/pilotCli.js', 'mcp'], env } },
    });
    expect(setup.alias).toBe("alias flexcrew-pilot='ELECTRON_RUN_AS_NODE=1 /Applications/FlexCrew.app/Contents/MacOS/FlexCrew /Applications/FlexCrew.app/Contents/Resources/app.asar/out/main/pilotCli.js'");
  });

  it('quotes a word only when it needs it, for the shell of this computer', () => {
    const launch = { command: '/Apps/Flex Crew.app/FlexCrew', args: ["/Users/me/it's/pilotCli.js"], env: { ...env, FLEXCREW_HOME: '/Users/me/my home' } };
    const setup = mcpSetup(launch);
    expect(setup.claudeCode).toBe("claude mcp add -e ELECTRON_RUN_AS_NODE=1 -e 'FLEXCREW_HOME=/Users/me/my home' flexcrew-pilot -- '/Apps/Flex Crew.app/FlexCrew' '/Users/me/it'\\''s/pilotCli.js' mcp");
    // The JSON takes the values as they are: no shell reads it.
    expect(JSON.parse(setup.json).mcpServers['flexcrew-pilot'].env.FLEXCREW_HOME).toBe('/Users/me/my home');
    const windows = mcpSetup({ command: 'C:\\Program Files\\FlexCrew\\FlexCrew.exe', args: ['C:\\x\\pilotCli.js'], env }, 'cmd');
    expect(windows.claudeCode).toBe('claude mcp add -e ELECTRON_RUN_AS_NODE=1 flexcrew-pilot -- "C:\\Program Files\\FlexCrew\\FlexCrew.exe" "C:\\x\\pilotCli.js" mcp');
    expect(windows.alias).toBeNull();
  });
});
