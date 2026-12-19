import { isAbsolute, join, relative, resolve } from 'node:path';

/**
 * Where the native screen helper is. A packaged app uses only its own bundled copy. A
 * development build uses the one built into `native/desktop-control/bin/`, unless the real-app
 * tests name a stand-in with `FLEXCREW_TEST_DESKTOP_HELPER`; that is honoured only inside the
 * test's own `FLEXCREW_HOME`, so a test never has to write into the source tree (where a stand-in
 * left behind by an interrupted run would pass for the real helper).
 */

export const TEST_HELPER_ENV = 'FLEXCREW_TEST_DESKTOP_HELPER';

export interface HelperPathContext {
  packaged: boolean;
  platform: NodeJS.Platform;
  /** The packaged app's resources folder. */
  resourcesPath: string;
  /** `native/desktop-control/bin` of the source tree, for development builds. */
  devBinDir: string;
  env: Readonly<Record<string, string | undefined>>;
}

export function nativeHelperPath(context: HelperPathContext): string {
  const exe = context.platform === 'win32' ? 'flexcrew-desktop-helper.exe' : 'flexcrew-desktop-helper';
  if (context.packaged) return join(context.resourcesPath, 'native-bin', context.platform, exe);
  return testHelperPath(context.env) ?? join(context.devBinDir, context.platform, exe);
}

/** The test's stand-in helper, when it is named and lies inside the test's FLEXCREW_HOME. */
function testHelperPath(env: HelperPathContext['env']): string | null {
  const file = env[TEST_HELPER_ENV];
  const home = env.FLEXCREW_HOME;
  if (!file || !home) return null;
  const inside = relative(resolve(home), resolve(file));
  return inside && !inside.startsWith('..') && !isAbsolute(inside) ? resolve(file) : null;
}
