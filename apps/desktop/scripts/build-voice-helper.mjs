/**
 * Build the native offline speech-to-text helper (`flexcrew-stt`) for one platform.
 *
 * Usage: node scripts/build-voice-helper.mjs [darwin|win32|linux]   (defaults to the host)
 *
 * Output goes to `native/voice-stt/bin/<platform>/`, separate from the desktop-control
 * helper, and electron-builder copies that tree to `resources/voice-stt-bin/`.
 */
import { execFileSync } from 'node:child_process';
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(__dirname, '../../..');
const SUPPORTED = new Set(['darwin', 'win32', 'linux']);
const platform = process.argv[2] ?? process.platform;

if (!SUPPORTED.has(platform)) {
  console.error(`Unsupported platform for native voice-stt helper: ${platform}`);
  process.exit(1);
}

/** Per-platform output directory that main-process helper lookup reads from. */
const outDir = resolve(repoRoot, 'native/voice-stt/bin', platform);
mkdirSync(outDir, { recursive: true });

function run(command, args) {
  execFileSync(command, args, { stdio: 'inherit' });
}

function buildMac() {
  const srcFile = resolve(repoRoot, 'native/voice-stt/mac/main.swift');
  const infoPlist = resolve(repoRoot, 'native/voice-stt/mac/Info.plist');
  const outFile = resolve(outDir, 'flexcrew-stt');
  // Private module cache per build so concurrent builds or other users never share state.
  const moduleCache = mkdtempSync(join(tmpdir(), 'flexcrew-stt-swift-cache-'));
  try {
    run('swiftc', [
      '-O',
      '-module-cache-path', moduleCache,
      '-framework', 'Foundation',
      '-framework', 'Speech',
      // Embed Info.plist (NSSpeechRecognitionUsageDescription); TCC kills the helper
      // on authorization requests without it.
      '-Xlinker', '-sectcreate', '-Xlinker', '__TEXT', '-Xlinker', '__info_plist', '-Xlinker', infoPlist,
      srcFile,
      '-o', outFile,
    ]);
  } finally {
    rmSync(moduleCache, { recursive: true, force: true });
  }
}

function buildWindows() {
  const projFile = resolve(repoRoot, 'native/voice-stt/win/FlexCrewSttHelper.csproj');
  run('dotnet', ['publish', projFile, '-c', 'Release', '-o', outDir]);
}

function buildLinux() {
  const manifestPath = resolve(repoRoot, 'native/voice-stt/linux/Cargo.toml');
  const builtBin = resolve(repoRoot, 'native/voice-stt/linux/target/release/flexcrew-stt');
  const outFile = resolve(outDir, 'flexcrew-stt');
  run('cargo', ['build', '--release', '--manifest-path', manifestPath]);
  copyFileSync(builtBin, outFile);
  chmodSync(outFile, 0o755);
}

if (platform === 'darwin') buildMac();
else if (platform === 'win32') buildWindows();
else buildLinux();

console.log(`Built flexcrew-stt helper into ${outDir}`);
