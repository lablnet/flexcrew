/**
 * The app's one log watch host: wired to the saved machines, native notifications and the primary
 * window. Started and stopped from `main/index.ts`.
 */
import { Notification } from 'electron';
import { defaultLogWatchStore } from '@flexcrew/core/services/server/logWatch/watchStore.js';
import { remoteHost } from '../remote/remoteHost.js';
import { ensurePrimaryWindow, getPrimaryWebContents } from '../windowRegistry.js';
import { createLogWatchHost } from './logWatchHost.js';

export const logWatchHost = createLogWatchHost({
  store: defaultLogWatchStore(),
  connectionOf: async id => (await remoteHost.list()).find(connection => connection.id === id) ?? null,
  notify(alert) {
    if (!Notification.isSupported()) return;
    const notification = new Notification({
      title: `${alert.machine} · ${alert.source}`,
      body: `${alert.matches} new log line${alert.matches === 1 ? '' : 's'} matched: ${alert.lines[0]?.slice(0, 120) ?? ''}`,
    });
    notification.on('click', () => {
      const win = ensurePrimaryWindow();
      win?.show();
      win?.focus();
      getPrimaryWebContents()?.send('server:open-watches');
    });
    notification.show();
  },
  changed: () => getPrimaryWebContents()?.send('server:watches-changed'),
  every(ms, tick) {
    const timer = setInterval(tick, ms);
    timer.unref?.();
    return () => clearInterval(timer);
  },
});
