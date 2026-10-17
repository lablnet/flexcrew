import { FolderCog } from 'lucide-react';
import { RemoteMachineBadge } from '../chat/RemoteMachineBadge.js';
import { FolderFileTree } from '../workspace/FolderFileTree.js';
import { CoworkFolderList } from '../cowork/CoworkFolderList.js';
import { PanelAction, PanelEmpty, SidebarPanel } from '../workspace/sidebar/SidebarPanel.js';
import { folderName } from '../workspace/sidebar/sidebarUtils.js';

/** What the Files tab needs: the Code chat's folder, or the Cowork chat's folders and how to change them. */
export type ExplorerContent =
  | { kind: 'code'; folder: string | null; onPickFolder: () => void; remote?: { machine: string; folder: string } }
  | { kind: 'cowork'; primary: string | null; connected: string[]; onAddFolders: () => void; onRemoveFolder: (path: string) => void; onSetPrimary: (path: string) => void };

/** The project's files as a tree; a file opens in the editor tab. */
export function ExplorerPane({ content }: { content: ExplorerContent }) {
  if (content.kind === 'cowork') {
    return (
      <SidebarPanel id="pane-explorer" title="Folders" subtitle="Open a folder, then click a file to edit it">
        <CoworkFolderList primary={content.primary} connectedDirs={content.connected} onAddFolders={content.onAddFolders} onRemoveFolder={content.onRemoveFolder} onSetPrimaryFolder={content.onSetPrimary} />
      </SidebarPanel>
    );
  }
  const { folder, onPickFolder, remote } = content;
  return (
    <SidebarPanel id="pane-explorer" title={folder ? folderName(folder) : 'Workspace'} subtitle="Click a file to open it in the editor"
      action={folder ? <PanelAction label="Change" title="Choose another project folder" icon={<FolderCog className="size-3" />} onClick={onPickFolder} /> : undefined}>
      {remote && <div className="mb-2 px-1"><RemoteMachineBadge machine={remote.machine} folder={remote.folder} /></div>}
      {folder
        ? <FolderFileTree rootDir={folder} fill />
        : <PanelEmpty action={<PanelAction label="Choose workspace" onClick={onPickFolder} />}>Choose a project folder to browse its files and run the agent.</PanelEmpty>}
    </SidebarPanel>
  );
}
