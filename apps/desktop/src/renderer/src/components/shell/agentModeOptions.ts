import { Code2, MessageSquare, Server, SlidersHorizontal } from 'lucide-react';
import type { ModeOption } from '@flexcrew/ui';
import type { AgentTab } from '../../lib/navigation.js';

/** The agent modes the desktop sidebar offers (the web app exposes its own subset). */
export const AGENT_MODE_OPTIONS: readonly ModeOption<AgentTab>[] = [
  { id: 'chat', label: 'Chat', hint: 'Conversations', icon: MessageSquare },
  { id: 'cowork', label: 'Cowork', hint: 'Files and connected apps', icon: SlidersHorizontal },
  { id: 'code', label: 'Code', hint: 'Work inside a code workspace', icon: Code2 },
  { id: 'server', label: 'Server', hint: 'Run and fix a remote machine', icon: Server },
];
