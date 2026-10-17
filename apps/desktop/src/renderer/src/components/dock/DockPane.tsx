import type { ComponentProps } from 'react';
import type { TaskTodo } from '@flexcrew/core/types/taskTodo.js';
import type { PaneId } from '../../lib/layout/paneLayout.js';
import { canPopOut } from '../../lib/popout.js';
import { ChangesPane } from '../review/ChangesPane.js';
import { TerminalPane } from '../terminal/TerminalDrawer.js';
import { TimelineDialog } from '../timeline/TimelineDialog.js';
import { BrowserPane } from './BrowserPane.js';
import { ChatViewPane } from './ChatViewPane.js';
import { FilePane } from './FilePane.js';
import { PlanPane } from './PlanPane.js';
import { TasksPane } from './TasksPane.js';
import { TestsPane } from './TestsPane.js';
import { ProjectPane } from './ProjectPane.js';
import { SubagentPane } from './SubagentPane.js';
import type { SubagentEntry } from '@flexcrew/core/types/subagent.js';
import type { ScheduledTask } from '@flexcrew/core/types/schedule.js';
import type { ContextFile } from '../../../../shared/types/workspace.js';
import type { DeliverableFile } from '../../../../shared/types.js';
import { DeliverablesPane } from './DeliverablesPane.js';
import { ContextPane } from './ContextPane.js';
import { ExplorerPane, type ExplorerContent } from './ExplorerPane.js';
import { SchedulePane } from './SchedulePane.js';
import { SideChatPane, type SideChatContent } from './SideChatPane.js';

/** What the panes show and do, the same whether a pane is in the dock or in a window of its own. */
export interface DockPaneContent {
  sessionName: string | undefined;
  /** The folder the Tests pane runs in (the chat's worktree, or its code folder). */
  testsRoot: string | undefined;
  todos: TaskTodo[];
  /** The chat's specialists (subagents) of the current turn. */
  subagents: SubagentEntry[];
  /** The chat is working (Changes and Timeline hold some actions back). */
  busy: boolean;
  /** Something covers the app, so the native browser page must hide. */
  appCovers: boolean;
  chat: Pick<ComponentProps<typeof ChatViewPane>, 'view' | 'live' | 'onOpenChat'>;
  changes: Pick<ComponentProps<typeof ChangesPane>, 'pane' | 'pullRequest'>;
  timeline: ComponentProps<typeof TimelineDialog>['timeline'];
  onCloseBrowser: () => void;
  /** The Files tab: the project folder (Code) or the chat's folders (Cowork). */
  explorer: ExplorerContent;
  /** The Context tab: what the agent touched, and the Cowork project it belongs to. */
  context: { files: ContextFile[]; projectName?: string };
  /** The Deliverables tab (Cowork). */
  deliverables: DeliverableFile[];
  /** The Schedule tab (Cowork). */
  schedule: { schedules: ScheduledTask[]; onNew: () => void; onOpen: () => void };
  /** The Side chat tab; null where there is no side chat to show. */
  sideChat: SideChatContent | null;
  /** Closing a docked pane, and moving a pane between the dock and its own window. */
  onClose: (pane: PaneId) => void;
  onWindowClosed: (pane: PaneId) => void;
  onPopOut: (pane: PaneId) => void;
  onDockBack: (pane: PaneId) => void;
}

interface DockPaneProps extends DockPaneContent {
  pane: PaneId;
  /** False while another tab of the same group is in front, or the dock is out of view. */
  visible: boolean;
  /** Drawn in a window of its own, not in the dock. */
  inWindow?: boolean;
}

/**
 * One pane of the dock: picks the component for `pane` and gives it the close and window buttons
 * that fit where it is drawn. A new pane is an id in `PANE_IDS` and a case here.
 */
export function DockPane({ pane, visible, inWindow = false, ...content }: DockPaneProps) {
  const leave = () => (inWindow ? content.onWindowClosed(pane) : content.onClose(pane));
  const windowing = canPopOut(pane) ? (inWindow ? { onDockBack: () => content.onDockBack(pane) } : { onPopOut: () => content.onPopOut(pane) }) : {};
  switch (pane) {
    // A browser tab behind another tab is hidden too, not squeezed to nothing.
    case 'browser': return content.sessionName ? <BrowserPane sessionName={content.sessionName} covered={content.appCovers || !visible} onClose={content.onCloseBrowser} /> : null;
    case 'explorer': return <ExplorerPane content={content.explorer} />;
    case 'context': return <ContextPane files={content.context.files} projectName={content.context.projectName} />;
    case 'deliverables': return <DeliverablesPane files={content.deliverables} />;
    case 'schedule': return <SchedulePane {...content.schedule} />;
    case 'sidechat': return content.sideChat ? <SideChatPane content={content.sideChat} onClose={leave} /> : null;
    case 'chat': return <ChatViewPane {...content.chat} onClose={leave} {...windowing} />;
    case 'tests': return <TestsPane sessionName={content.sessionName} root={content.testsRoot} onClose={leave} />;
    case 'project': return <ProjectPane key={content.sessionName} sessionName={content.sessionName} visible={visible} onClose={leave} />;
    case 'tasks': return <TasksPane visible={visible} onClose={leave} {...windowing} />;
    case 'subagent': return <SubagentPane sessionName={content.sessionName} subagents={content.subagents} visible={visible} onClose={leave} {...windowing} />;
    case 'plan': return <PlanPane todos={content.todos} onClose={leave} {...windowing} />;
    case 'changes': return <ChangesPane docked open {...content.changes} busy={content.busy} onClose={leave} {...windowing} />;
    case 'timeline': return <TimelineDialog docked open timeline={content.timeline} busy={content.busy} onClose={leave} {...windowing} />;
    case 'terminal': return <TerminalPane onClose={leave} {...windowing} />;
    default: return <FilePane onClose={leave} {...windowing} />;
  }
}
