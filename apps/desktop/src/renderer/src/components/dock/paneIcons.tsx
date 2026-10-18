import { Activity, Clock, FileOutput, FileText, FlaskConical, FolderCog, FolderTree, Globe, History, ListChecks, MessageSquare, MessagesSquare, Paperclip, Diff, Terminal, Users } from 'lucide-react';
import type { ReactNode } from 'react';
import type { PaneId } from '../../lib/layout/paneLayout.js';

/** The icon of each pane, in the "+" menu, the empty panel and (where a pane has one) its header. */
export function paneIcon(pane: PaneId, size = 16): ReactNode {
  switch (pane) {
    case 'explorer': return <FolderTree size={size} />;
    case 'plan': return <ListChecks size={size} />;
    case 'context': return <Paperclip size={size} />;
    case 'tasks': return <Activity size={size} />;
    case 'schedule': return <Clock size={size} />;
    case 'changes': return <Diff size={size} />;
    case 'browser': return <Globe size={size} />;
    case 'terminal': return <Terminal size={size} />;
    case 'tests': return <FlaskConical size={size} />;
    case 'timeline': return <History size={size} />;
    case 'sidechat': return <MessagesSquare size={size} />;
    case 'project': return <FolderCog size={size} />;
    case 'subagent': return <Users size={size} />;
    case 'chat': return <MessageSquare size={size} />;
    case 'deliverables': return <FileOutput size={size} />;
    case 'files': return <FileText size={size} />;
  }
}
