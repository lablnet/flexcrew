import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(__dirname, '../../..');
const platform = process.platform;

if (platform === 'darwin') {
  const outDir = resolve(repoRoot, 'native/desktop-control/bin/darwin');
  const outFile = resolve(outDir, 'flexcrew-stt');
  const srcFile = resolve(repoRoot, 'native/voice-stt/mac/main.swift');
  mkdirSync(outDir, { recursive: true });
  execFileSync(
    'swiftc',
    [
      '-O',
      '-module-cache-path',
      '/tmp/swift-cache',
      '-framework',
      'Foundation',
      '-framework',
      'Speech',
      srcFile,
      '-o',
      outFile,
    ],
    { stdio: 'inherit' },
  );
} else if (platform === 'win32') {
  const outDir = resolve(repoRoot, 'native/desktop-control/bin/win32');
  const projFile = resolve(repoRoot, 'native/voice-stt/win/FlexCrewSttHelper.csproj');
  mkdirSync(outDir, { recursive: true });
  execFileSync(
    'dotnet',
    ['publish', projFile, '-c', 'Release', '-o', outDir],
    { stdio: 'inherit' },
  );
} else if (platform === 'linux') {
  const outDir = resolve(repoRoot, 'native/desktop-control/bin/linux');
  const manifestPath = resolve(repoRoot, 'native/voice-stt/linux/Cargo.toml');
  const builtBin = resolve(repoRoot, 'native/voice-stt/linux/target/release/flexcrew-stt');
  mkdirSync(outDir, { recursive: true });
  execFileSync(
    'cargo',
    ['build', '--release', '--manifest-path', manifestPath],
    { stdio: 'inherit' },
  );
  copyFileSync(builtBin, resolve(outDir, 'flexcrew-stt'));
} else {
  console.error(`Unsupported platform for native voice-stt helper: ${platform}`);
  process.exit(1);
}
