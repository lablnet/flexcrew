import { describe, expect, it } from 'vitest';
import { join } from 'node:path';
import { TEST_HELPER_ENV, nativeHelperPath } from './helperPath.js';

const base = { platform: 'darwin' as const, resourcesPath: '/App/Resources', devBinDir: '/src/native/desktop-control/bin' };
const home = '/tmp/test-home';

describe('where the screen helper is', () => {
  it('uses the bundled helper in a packaged app, whatever the environment says', () => {
    const env = { FLEXCREW_HOME: home, [TEST_HELPER_ENV]: join(home, 'fake-helper') };
    expect(nativeHelperPath({ ...base, packaged: true, env })).toBe('/App/Resources/native-bin/darwin/flexcrew-desktop-helper');
  });

  it('uses the helper built in the source tree in a development build', () => {
    expect(nativeHelperPath({ ...base, packaged: false, env: {} })).toBe('/src/native/desktop-control/bin/darwin/flexcrew-desktop-helper');
    expect(nativeHelperPath({ ...base, platform: 'win32', packaged: false, env: {} })).toBe(join('/src/native/desktop-control/bin', 'win32', 'flexcrew-desktop-helper.exe'));
  });

  it("uses a test's stand-in only inside that test's FLEXCREW_HOME", () => {
    const named = (file: string) => nativeHelperPath({ ...base, packaged: false, env: { FLEXCREW_HOME: home, [TEST_HELPER_ENV]: file } });
    expect(named(join(home, 'fake-helper'))).toBe(join(home, 'fake-helper'));
    expect(named('/usr/local/bin/anything')).toBe('/src/native/desktop-control/bin/darwin/flexcrew-desktop-helper');
    expect(named(join(home, '../elsewhere/fake'))).toBe('/src/native/desktop-control/bin/darwin/flexcrew-desktop-helper');
    expect(named(home)).toBe('/src/native/desktop-control/bin/darwin/flexcrew-desktop-helper');
    expect(nativeHelperPath({ ...base, packaged: false, env: { [TEST_HELPER_ENV]: join(home, 'fake-helper') } })).toBe('/src/native/desktop-control/bin/darwin/flexcrew-desktop-helper');
  });
});
