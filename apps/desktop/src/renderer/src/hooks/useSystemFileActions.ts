/** Hand a file to the operating system: open it with the default program, or show it in the file manager. The host checks the path. */
export function useSystemFileActions() {
  return {
    openWithDefault: (path: string) => { void window.agentApi.openPathExternal(path); },
    showInFolder: (path: string) => { void window.agentApi.showItemInFolder(path); },
  };
}
