import dns from 'node:dns';
import { isLoopbackHost } from '../policy.js';
import { blocked, networkRestricted, type Replace } from './context.js';

type Methods = Record<string, (...args: unknown[]) => unknown>;
const isDnsMethod = (name: string) => name === 'lookup' || name === 'lookupService' || name.startsWith('resolve') || name === 'reverse';

/**
 * DNS itself can transmit data even if a later TCP connection is denied. Only loopback `lookup` is
 * allowed; the callback API throws synchronously and the promise API rejects.
 */
function guardModule(replace: Replace, target: Methods, async: boolean): void {
  for (const name of Object.keys(target).filter(key => isDnsMethod(key) && typeof target[key] === 'function')) {
    const original = target[name]!;
    replace(target, name, function (...args: unknown[]) {
      const check = () => {
        if (!networkRestricted()) return;
        if (name !== 'lookup' || typeof args[0] !== 'string' || !isLoopbackHost(args[0])) throw blocked();
        if (args[0].toLowerCase() === 'localhost') args[0] = '127.0.0.1';
      };
      if (async) return (async () => { check(); return Reflect.apply(original, target, args); })();
      check();
      return Reflect.apply(original, target, args);
    });
  }
}

/** Resolver instances have their own methods and must follow the same deny policy. */
function guardResolvers(replace: Replace): void {
  for (const [prototype, isAsync] of [
    [dns.Resolver.prototype, false],
    [dns.promises.Resolver.prototype, true],
  ] as const) {
    for (const name of Object.getOwnPropertyNames(prototype)) {
      if (!name.startsWith('resolve') && name !== 'reverse') continue;
      const target = prototype as unknown as Methods;
      const original = target[name]!;
      replace(target, name, isAsync
        ? async function (this: unknown, ...args: unknown[]) {
            if (networkRestricted()) throw blocked();
            return Reflect.apply(original, this, args);
          }
        : function (this: unknown, ...args: unknown[]) {
            if (networkRestricted()) throw blocked();
            return Reflect.apply(original, this, args);
          });
    }
  }
}

export function guardDns(replace: Replace): void {
  guardModule(replace, dns as unknown as Methods, false);
  guardModule(replace, dns.promises as unknown as Methods, true);
  guardResolvers(replace);
}
