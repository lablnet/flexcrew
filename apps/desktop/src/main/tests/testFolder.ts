/**
 * The folder the open Code chat's tests run in. A chat on another machine has its own folder there
 * (its worktree's, once it has one); the app's "current Code folder" is a local setting that
 * follows whichever chat was opened last and says nothing about that machine.
 */
export function testFolderOf(state: { remote?: { folder: string }; worktree?: { enabled: boolean; path: string | null }; codeWorkspaceFolder?: string | null }): string | null {
  if (state.remote) return state.remote.folder;
  return (state.worktree?.enabled ? state.worktree.path : state.codeWorkspaceFolder) ?? null;
}
