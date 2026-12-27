import { ChevronsLeft, ChevronsRight, Clock, Database, FileText, FolderKanban, GitBranch, Inbox, MessageSquare, MousePointer2, Palette, PanelLeft, Settings, Sparkles, Wallet } from 'lucide-react';
import { useFileViewer } from '../../contexts/FileViewerContext.js';
import type { DeliverableFile } from '../../../../shared/types.js';
import type { MainView } from '../../../../shared/types/workspace.js';
import { isAgentTab } from '../../lib/navigation.js';
import { RailButton } from '@flexcrew/ui';
import { useRailLabels } from '../../hooks/useRailLabels.js';
import { cn } from '@lablnet/ui';
import { RAIL_WIDE_WIDTH, RAIL_WIDTH } from '../../lib/layout/sidePanels.js';
import { PrivateModeBadge } from './PrivateModeBadge.js';

interface ShellRailProps {
  mainView: MainView;
  panelOpen: boolean;
  deliverables: DeliverableFile[];
  schedulesCount: number;
  onTogglePanel: () => void;
  onShowChats: () => void;
  onOpenDesign?: () => void;
  onOpenDiagram?: () => void;
  onOpenDatahub?: () => void;
  onOpenFinance?: () => void;
  onNavigatePage: (view: 'projects' | 'schedule') => void;
  onOpenArtifacts?: () => void;
  onOpenSettings?: () => void;
  crewVisible?: boolean;
  onToggleCrew?: () => void;
  /** Opens the Flex Pilot bar: a task done on this computer. */
  onOpenFlexPilot?: () => void;
  /** Background chats waiting for the user; the inbox button shows only when there are any. */
  waitingCount?: number;
  onOpenInbox?: () => void;
}

/**
 * Always-visible icon rail: chats, the specialised workspaces and app-level pages.
 * Names live in hover tooltips so the rail stays narrow. The buttons carry their own spacing and shrink
 * in a short window (`RailButton`), so Settings at the bottom always stays in view.
 */
export function ShellRail(props: ShellRailProps) {
  const { mainView, deliverables } = props;
  const { openFile } = useFileViewer();
  const [wide, setWide] = useRailLabels();
  const rb = { expanded: wide } as const;
  return (
    <aside aria-label="Workspaces" style={{ width: wide ? RAIL_WIDE_WIDTH : RAIL_WIDTH }} className={cn('flex h-full shrink-0 select-none flex-col bg-surface-sidebar pb-2.5 pt-[2.375rem]', wide ? 'items-stretch px-2' : 'items-center')}>
      <RailButton {...rb} icon={PanelLeft} label={props.panelOpen ? 'Hide chats' : 'Show chats'} onClick={props.onTogglePanel} />
      <div className={cn('my-1.5 h-px shrink-0 bg-white/[0.08]', wide ? 'mx-2' : 'w-6')} />
      <RailButton {...rb} icon={MessageSquare} label="Chats" active={isAgentTab(mainView)} onClick={props.onShowChats} />
      <RailButton {...rb} icon={Palette} label="Design" active={mainView === 'design'} onClick={props.onOpenDesign} />
      <RailButton {...rb} icon={GitBranch} label="Diagram" active={mainView === 'diagram'} onClick={props.onOpenDiagram} />
      <RailButton {...rb} icon={Database} label="DataHub" active={mainView === 'datahub'} onClick={props.onOpenDatahub} />
      <RailButton {...rb} icon={Wallet} label="Finance" active={mainView === 'finance'} onClick={props.onOpenFinance} />
      <div className={cn('my-1.5 h-px shrink-0 bg-white/[0.08]', wide ? 'mx-2' : 'w-6')} />
      <RailButton {...rb} icon={FolderKanban} label="Projects" active={mainView === 'projects'} onClick={() => props.onNavigatePage('projects')} />
      <RailButton {...rb} icon={FileText} label="Artifacts" badge={deliverables.length || undefined}
        onClick={() => {
          if (props.onOpenArtifacts) props.onOpenArtifacts();
          else if (deliverables.length > 0) openFile(deliverables[deliverables.length - 1].path);
        }} />
      <RailButton {...rb} icon={Clock} label="Scheduled" active={mainView === 'schedule'} badge={props.schedulesCount || undefined} onClick={() => props.onNavigatePage('schedule')} />
      <div className="min-h-0 flex-1" />
      {!!props.waitingCount && (
        <RailButton {...rb} icon={Inbox} label="Waiting for you" badge={props.waitingCount} onClick={props.onOpenInbox} />
      )}
      <RailButton {...rb} icon={MousePointer2} label="Flex Pilot" onClick={props.onOpenFlexPilot} />
      <RailButton {...rb} icon={Sparkles} label={props.crewVisible ? 'Hide Desktop Crew' : 'Desktop Crew'} active={props.crewVisible} onClick={props.onToggleCrew} />
      <RailButton {...rb} icon={wide ? ChevronsLeft : ChevronsRight} label={wide ? 'Collapse' : 'Expand'} onClick={() => setWide(!wide)} />
      <RailButton {...rb} icon={Settings} label="Settings" onClick={props.onOpenSettings} />
      <PrivateModeBadge expanded={wide} />
    </aside>
  );
}
