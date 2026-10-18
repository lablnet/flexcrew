import net from 'node:net';
import { privateHostAddressAllowed } from '../runtime.js';
import { blocked, networkRestricted, type Replace } from './context.js';

/** TCP: only the configured inference endpoint is reachable, and no sockets by path or custom lookup. */
export function guardTcp(replace: Replace): void {
  const connect = net.Socket.prototype.connect;
  replace(net.Socket.prototype, 'connect', function (this: net.Socket, ...args: unknown[]) {
    // Node's net.connect passes a normalized [options, callback] array to Socket.connect.
    const values = Array.isArray(args[0]) ? args[0] : args;
    const first = values[0];
    const options = typeof first === 'object' && first !== null ? first as net.NetConnectOpts : undefined;
    const host = options && 'host' in options ? options.host ?? 'localhost' : typeof values[1] === 'string' ? values[1] : 'localhost';
    const port = Number(options && 'port' in options ? options.port : first);
    if (networkRestricted() && (!Number.isInteger(port) || !privateHostAddressAllowed(host, port)
      || (options && (('path' in options && options.path != null) || ('lookup' in options && options.lookup != null))))) throw blocked();
    return Reflect.apply(connect, this, args);
  } as typeof connect);
}
