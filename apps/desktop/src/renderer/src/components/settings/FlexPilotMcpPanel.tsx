import { Bot, Copy } from 'lucide-react';
import { Button } from '@lablnet/ui';
import { useFlexPilotMcp } from '../../hooks/useFlexPilotMcp.js';
import { mcpStatusLine } from '../../lib/flexPilot.js';
import { SettingsCard } from './SettingsCard.js';

/** How to let an AI agent (Claude Code, Cursor, Claude Desktop) use Flex Pilot over MCP. Markup only. */
export function FlexPilotMcpPanel() {
  const mcp = useFlexPilotMcp();
  const info = mcp.info;
  return (
    <div className="mt-4">
      <SettingsCard icon={Bot} title="Use Flex Pilot from AI agents"
        description="Agents on this computer can give Flex Pilot tasks through MCP, with the command that ships in this app (nothing else to install). The agent starts it itself; FlexCrew must be open, with the switch above on. Agents can never take over your pointer, and only you answer Flex Pilot's questions."
        action={<Button variant="outline" size="sm" onClick={mcp.refresh}>Check again</Button>}>
        <div className="space-y-4 p-5">
          {info && <p role="status" aria-label="Connection for agents" className={`m-0 text-xs ${info.listening ? 'text-emerald-300' : 'text-amber-300'}`}>{mcpStatusLine(info)}</p>}
          {info && (
            <>
              <McpSnippet label="Claude Code: run this in a terminal" text={info.claudeCode} copied={mcp.copied === 'claudeCode'} onCopy={() => void mcp.copy('claudeCode')} />
              <McpSnippet label="Other MCP clients (Cursor, Claude Desktop): add this to their MCP settings" text={info.json} copied={mcp.copied === 'json'} onCopy={() => void mcp.copy('json')} />
              {info.alias && <McpSnippet label={'A terminal: add this alias, then run flexcrew-pilot "a task"'} text={info.alias} copied={mcp.copied === 'alias'} onCopy={() => void mcp.copy('alias')} />}
            </>
          )}
        </div>
      </SettingsCard>
    </div>
  );
}

function McpSnippet(props: { label: string; text: string; copied: boolean; onCopy: () => void }) {
  return (
    <div className="space-y-1.5">
      <div className="flex min-w-0 items-center gap-2">
        <p className="m-0 min-w-0 flex-1 truncate text-xs font-medium text-white" title={props.label}>{props.label}</p>
        <Button variant="outline" size="sm" aria-label={`Copy: ${props.label}`} onClick={props.onCopy}><Copy className="mr-1.5 h-3.5 w-3.5" />{props.copied ? 'Copied' : 'Copy'}</Button>
      </div>
      <pre className="m-0 overflow-x-auto whitespace-pre-wrap break-all rounded-lg border border-white/10 bg-black/20 p-2.5 text-xs text-white"><code>{props.text}</code></pre>
    </div>
  );
}
