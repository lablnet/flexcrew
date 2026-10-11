import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { ChromeBridgeStatus } from '@flexcrew/core/types/browserProfiles.js';
import { ChromeBridgeCard } from './ChromeBridgeCard.js';

function render(hostInstalled?: boolean, connected = false) {
  const status: ChromeBridgeStatus | null = hostInstalled === undefined ? null : {
    connected, running: true, nativeHostInstalled: hostInstalled,
    installedBrowsers: hostInstalled ? ['Google Chrome'] : [], socketPath: '', tabs: [],
  };
  return renderToStaticMarkup(createElement(ChromeBridgeCard, {
    backendMode: 'chrome-extension', status, busyAction: null,
    onSelectBackend: vi.fn(), onInstallHost: vi.fn(), onUninstallHost: vi.fn(),
    onRefreshTabs: vi.fn(), onFocusTab: vi.fn(),
  }));
}

describe('Chrome bridge setup actions', () => {
  it('waits for host status before offering installation', () => {
    const html = render();
    expect(html).toContain('Checking Chrome connection');
    expect(html).not.toContain('Install Native Host');
    expect(html).not.toContain('Uninstall');
  });

  it('offers installation when the host is missing', () => {
    const html = render(false);
    expect(html).toContain('Install Native Host');
    expect(html).not.toContain('Uninstall');
  });

  it('offers reconnection when the host is installed and Chrome is disconnected', () => {
    const html = render(true);
    expect(html).toContain('Reconnect to Desktop');
    expect(html).toContain('Uninstall');
    expect(html).not.toContain('Install Native Host');
  });

  it('hides setup instructions when Chrome is already connected', () => {
    const html = render(true, true);
    expect(html).toContain('Chrome connected');
    expect(html).toContain('Installed for Google Chrome');
    expect(html).toContain('Uninstall');
    for (const obsolete of ['Install Native Host', 'Chrome Web Store', 'Reconnect to Desktop']) {
      expect(html).not.toContain(obsolete);
    }
  });
});
