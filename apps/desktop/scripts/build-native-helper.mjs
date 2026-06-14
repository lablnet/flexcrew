import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(__dirname, '../../..');
const platform = process.platform;

if (platform === 'darwin') {
  const outDir = resolve(repoRoot, 'native/desktop-control/bin/darwin');
  const outFile = resolve(outDir, 'flexcrew-desktop-helper');
  const srcFile = resolve(repoRoot, 'native/desktop-control/mac/Sources/main.swift');
  mkdirSync(outDir, { recursive: true });
  execFileSync(
    'swiftc',
    [
      '-O',
      '-module-cache-path',
      '/tmp/swift-cache',
      '-framework',
      'AppKit',
      '-framework',
      'ApplicationServices',
      '-framework',
      'CoreGraphics',
      '-framework',
      'ScreenCaptureKit',
      srcFile,
      '-o',
      outFile,
    ],
    { stdio: 'inherit' },
  );
} else if (platform === 'win32') {
  const outDir = resolve(repoRoot, 'native/desktop-control/bin/win32');
  const projFile = resolve(repoRoot, 'native/desktop-control/win/FlexCrewDesktopHelper.csproj');
  mkdirSync(outDir, { recursive: true });
  execFileSync(
    'dotnet',
    ['publish', projFile, '-c', 'Release', '-o', outDir],
    { stdio: 'inherit' },
  );
} else if (platform === 'linux') {
  const outDir = resolve(repoRoot, 'native/desktop-control/bin/linux');
  const manifestPath = resolve(repoRoot, 'native/desktop-control/linux/Cargo.toml');
  const builtBin = resolve(repoRoot, 'native/desktop-control/linux/target/release/flexcrew-desktop-helper');
  mkdirSync(outDir, { recursive: true });
  execFileSync(
    'cargo',
    ['build', '--release', '--manifest-path', manifestPath],
    { stdio: 'inherit' },
  );
  copyFileSync(builtBin, resolve(outDir, 'flexcrew-desktop-helper'));
} else {
  console.error(`Unsupported platform for native desktop-control helper: ${platform}`);
  process.exit(1);
}
