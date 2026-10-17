import childProcess from 'node:child_process';
import { privacyConfiguration } from '../runtime.js';
import { isPrivateProcessLaunch, privateProcessLaunch } from '../processBoundary.js';
import { nativeRuntimeActive, type Replace } from './context.js';

/** Subprocesses: every launch is wrapped in the offline OS sandbox, synchronous convenience APIs are refused. */
export function guardProcesses(replace: Replace): void {
  // ChildProcess.spawn is the common async boundary, including exec/execFile/fork.
  type InternalSpawn = { file: string; args: string[]; cwd?: string };
  const prototype = childProcess.ChildProcess.prototype as unknown as { spawn(options: InternalSpawn): number };
  const spawn = prototype.spawn;
  replace(prototype, 'spawn', function (this: unknown, options: InternalSpawn) {
    if (!privacyConfiguration().privateMode || nativeRuntimeActive()) return Reflect.apply(spawn, this, [options]);
    if (isPrivateProcessLaunch(options.file, options.args.slice(1))) return Reflect.apply(spawn, this, [options]);
    const launch = privateProcessLaunch(options.file, options.args.slice(1), options.cwd);
    return Reflect.apply(spawn, this, [{ ...options, file: launch.file, args: [launch.file, ...launch.args] }]);
  });
  const spawnSync = childProcess.spawnSync;
  replace(childProcess, 'spawnSync', ((file: string, args?: readonly string[] | object, options?: object) => {
    const actualArgs = Array.isArray(args) ? args : [];
    const actualOptions = Array.isArray(args) ? options : args;
    if (!privacyConfiguration().privateMode || nativeRuntimeActive()) return Reflect.apply(spawnSync, childProcess, [file, args, options]);
    if ((actualOptions as { shell?: boolean | string })?.shell) throw new Error('Use asynchronous isolated shell execution in private mode.');
    if (isPrivateProcessLaunch(file, actualArgs)) return spawnSync(file, actualArgs, actualOptions);
    const launch = privateProcessLaunch(file, actualArgs, (actualOptions as { cwd?: string })?.cwd);
    return spawnSync(launch.file, launch.args, actualOptions);
  }) as typeof spawnSync);
  // Synchronous convenience APIs close over internal spawnSync and bypass exported bindings.
  for (const name of ['execSync', 'execFileSync'] as const) {
    const original = childProcess[name];
    replace(childProcess, name, function (...args: unknown[]) {
      if (privacyConfiguration().privateMode && !nativeRuntimeActive()) throw new Error('Synchronous process execution is unavailable in private mode. Use the isolated shell.');
      return Reflect.apply(original, childProcess, args);
    } as never);
  }
}
