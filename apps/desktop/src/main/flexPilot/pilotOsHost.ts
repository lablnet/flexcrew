/**
 * The OS calls behind Flex Pilot's `open` and `copy`. Core has already checked every target
 * (`desktop/openTargets.ts`): links are http, https or a mail draft, folders are known names,
 * apps are plain names that passed the app policy. This adapter only carries them out.
 */

import type { ClipboardHost, KnownFolder, OpenHost } from '@flexcrew/core/services/flexPilot/desktop/openTargets.js';
import type { Rect } from '@flexcrew/core/services/flexPilot/grammar/types.js';

/** What the adapter needs from Electron and Node, injected so it is tested without them. */
export interface PilotOsDeps {
  platform: NodeJS.Platform;
  openExternal(url: string): Promise<void>;
  /** Electron's `shell.openPath`: resolves to an error text, empty on success. */
  openPath(path: string): Promise<string>;
  folderPath(folder: KnownFolder): string;
  /** Runs a program with arguments, no shell; rejects when it fails. */
  run(file: string, args: readonly string[]): Promise<void>;
  writeImage(dataUrl: string, region: Rect): void;
}

/** The macOS program that launches or switches to an app by name. */
const MAC_OPEN = '/usr/bin/open';

export function createPilotOpener(deps: PilotOsDeps): OpenHost {
  return {
    openLink: (url) => deps.openExternal(url),
    async openFolder(folder) {
      const error = await deps.openPath(deps.folderPath(folder));
      if (error) throw new Error(error);
    },
    async openApp(name, { background }) {
      if (deps.platform !== 'darwin') throw new Error('opening an app by name is only available on macOS for now');
      // `-g` launches or switches without bringing the app in front. The name cannot start with
      // "-" (core refuses it), and `-a` takes the very next argument as the app.
      await deps.run(MAC_OPEN, background ? ['-g', '-a', name] : ['-a', name]);
    },
  };
}

export function createPilotClipboard(deps: Pick<PilotOsDeps, 'writeImage'>): ClipboardHost {
  return {
    async copyImage(dataUrl, region) {
      deps.writeImage(dataUrl, region);
    },
  };
}
