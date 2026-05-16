import type { App } from 'electron';

/** Prefer HTTPS over TCP when a site's HTTP/3 / UDP path is unreliable. */
export function configureBrowserNetwork(application: Pick<App, 'commandLine'>): void {
  // Must run before app.ready. Certificate verification remains enabled.
  application.commandLine.appendSwitch('disable-quic');
}
