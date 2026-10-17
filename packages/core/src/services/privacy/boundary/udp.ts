import dgram from 'node:dgram';
import { privacyConfiguration } from '../runtime.js';
import { blocked, type Replace } from './context.js';

type Methods = Record<string, (...args: unknown[]) => unknown>;

/** UDP: no host exception exists, so every datagram operation is refused in private mode. */
export function guardUdp(replace: Replace): void {
  const originalCreate = dgram.createSocket;
  replace(dgram, 'createSocket', function (this: unknown, ...args: unknown[]) {
    if (privacyConfiguration().privateMode) throw blocked();
    return Reflect.apply(originalCreate, this, args);
  } as typeof dgram.createSocket);

  const proto = dgram.Socket.prototype as unknown as Methods;
  for (const name of ['send', 'connect', 'bind', 'bindSync', 'connectSync', 'addMembership', 'addSourceSpecificMembership'] as const) {
    const original = proto[name];
    if (typeof original !== 'function') continue;
    replace(proto, name, function (this: dgram.Socket, ...args: unknown[]) {
      if (privacyConfiguration().privateMode) throw blocked();
      return Reflect.apply(original, this, args);
    });
  }
}
