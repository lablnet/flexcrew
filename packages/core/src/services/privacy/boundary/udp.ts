import dgram from 'node:dgram';
import { privacyConfiguration } from '../runtime.js';
import { blocked, type Replace } from './context.js';

/** UDP: no host exception exists, so every datagram operation is refused in private mode. */
export function guardUdp(replace: Replace): void {
  for (const name of ['send', 'connect', 'bind', 'addMembership', 'addSourceSpecificMembership'] as const) {
    const original = dgram.Socket.prototype[name];
    replace(dgram.Socket.prototype, name, function (this: dgram.Socket, ...args: unknown[]) {
      if (privacyConfiguration().privateMode) throw blocked();
      return Reflect.apply(original, this, args);
    } as never);
  }
}
