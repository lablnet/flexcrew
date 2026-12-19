// Compiles and runs the macOS helper's pure checks (native/desktop-control/mac/Checks/), which
// need no screen or permissions. Other platforms have no such checks yet and skip.
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');

if (process.platform !== 'darwin') {
  console.log('Native helper checks run on macOS only; skipped.');
  process.exit(0);
}

const sources = resolve(repoRoot, 'native/desktop-control/mac/Sources');
const checks = [
  { check: 'SecureFieldMaskCheck.swift', uses: ['SecureFieldMask.swift'] },
  { check: 'AppCaptureCheck.swift', uses: ['AppCapture.swift'] },
  { check: 'TextVerificationCheck.swift', uses: ['TextVerification.swift'] },
];
const out = mkdtempSync(join(tmpdir(), 'flexcrew-native-check-'));
try {
  for (const { check, uses } of checks) {
    const name = check.replace(/\.swift$/, '');
    const binary = join(out, `${name}.bin`);
    // Swift runs top-level statements only from a file named main.swift.
    const entry = join(out, name, 'main.swift');
    mkdirSync(dirname(entry), { recursive: true });
    copyFileSync(resolve(repoRoot, 'native/desktop-control/mac/Checks', check), entry);
    execFileSync(
      'swiftc',
      [
        '-module-cache-path',
        join(out, 'swift-cache'),
        '-framework',
        'AppKit',
        '-framework',
        'ApplicationServices',
        '-framework',
        'CoreGraphics',
        '-framework',
        'ScreenCaptureKit',
        entry,
        ...uses.map((name) => resolve(sources, name)),
        '-o',
        binary,
      ],
      { stdio: 'inherit' },
    );
    execFileSync(binary, [], { stdio: 'inherit' });
  }
} finally {
  rmSync(out, { recursive: true, force: true });
}
