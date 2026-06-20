/** Real VM smoke test. No mocks; fails if the runtime cannot boot or execute in a Linux guest. */
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import * as os from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const core = relative => import(pathToFileURL(path.join(root, 'packages/core/dist', relative)).href);
if (!['darwin', 'linux', 'win32'].includes(process.platform) || !['arm64', 'x64'].includes(process.arch) || (process.platform === 'darwin' && process.arch !== 'arm64')) throw new Error('No native adapter for this platform/architecture.');
const { NativeRuntimeInstaller } = await core('execution/hypermachine/NativeRuntimeInstaller.js');
const { HypermachineManager } = await core('execution/hypermachine/HypermachineManager.js');
const { createNativeHypermachineBridge } = await core('execution/hypermachine/HypermachineBridge.js');
const { SkillRunner } = await core('services/skills/SkillRunner.js');
const { withToolCancellation } = await core('services/agent/interrupt.js');
const temporary = await fs.mkdtemp(path.join(os.tmpdir(), 'flexcrew-native-smoke-'));
const manager = new HypermachineManager();
const bridge = createNativeHypermachineBridge(manager);
try {
  const localIndex = process.argv.indexOf('--install-local');
  if (localIndex >= 0) await new NativeRuntimeInstaller().install({ localDirectory: path.resolve(process.argv[localIndex + 1]) });
  const workspace = path.join(temporary, 'workspace');
  const skill = path.join(temporary, 'skills', 'smoke');
  const secret = path.join(temporary, 'unshared-secret.txt');
  await fs.mkdir(workspace, { recursive: true });
  await fs.mkdir(path.join(skill, 'scripts'), { recursive: true });
  await fs.writeFile(secret, 'must-not-be-readable-in-the-guest');
  await fs.writeFile(path.join(workspace, 'input.txt'), 'real native guest');
  await fs.writeFile(path.join(skill, 'SKILL.md'), '---\nname: smoke\ndescription: Native execution smoke test\n---\nCreate a text artifact.');
  await fs.writeFile(path.join(skill, 'scripts', 'run.py'), 'import os,pathlib\nfrom docx import Document\ntext=pathlib.Path("input.txt").read_text()\noutput=pathlib.Path(os.environ["FLEXCREW_OUTPUT_DIR"])\n(output/"result.txt").write_text(text)\ndocument=Document()\ndocument.add_paragraph(text)\ndocument.save(output/"result.docx")\n');
  const runner = new SkillRunner((command, cwd, timeout) => bridge.runCommand(command, cwd, timeout).then(result => ({ ...result, tier: 'vm' })), async () => false, () => 'native-smoke', bridge.withSkillWorkspace);
  const result = await runner.run({ skill: { name: 'smoke', description: 'Native smoke test', path: path.join(skill, 'SKILL.md') }, script: 'scripts/run.py', workspaceRoot: workspace });
  assert.equal(result.ok, true, JSON.stringify(result));
  assert.equal(await fs.readFile(path.join(workspace, '.flexcrew/skill-runs/native-smoke/result.txt'), 'utf8'), 'real native guest');
  assert.equal((await fs.readFile(path.join(workspace, '.flexcrew/skill-runs/native-smoke/result.docx'))).subarray(0, 2).toString(), 'PK');
  await bridge.withSkillWorkspace(workspace, skill, async paths => {
    const command = async (text, timeout = 5) => bridge.runCommand(text, paths.workspaceRoot, timeout);
    assert.match((await command('uname -sm')).stdout, process.arch === 'arm64' ? /Linux aarch64/ : /Linux x86_64/);
    assert.equal((await command('printf hello > created.txt')).exitCode, 0);
    assert.equal((await command(`test ! -e '${secret}'`)).exitCode, 0, 'Unshared host files leaked');
    assert.notEqual((await command(`touch '${paths.skillRoot}/must-not-write'`)).exitCode, 0, 'Skill mount is writable');
    assert.notEqual((await command('touch /sbin/must-not-write')).exitCode, 0, 'Guest system files are writable');
    assert.notEqual((await command('touch /dev/must-not-write')).exitCode, 0, 'Guest device tree is writable');
    const controlSocket = await command(`python3 -c 'import socket,sys
try:
 s=socket.socket(socket.AF_VSOCK,socket.SOCK_STREAM)
except OSError:
 sys.exit(0)
sys.exit(1)'`);
    assert.equal(controlSocket.exitCode, 0, 'Command can create a hypervisor control socket');
    assert.equal((await command('ls /sys/class/net')).stdout.trim(), 'lo', 'Unexpected guest network device');
    if (process.platform === 'win32') {
      assert.equal((await command('test ! -e /mnt/c/Windows && test ! -x /init')).exitCode, 0, 'WSL host drive or interop helper leaked');
    }
    assert.equal((await command('sleep 30', .25)).exitCode, 124, 'Guest timeout failed');
    const controller = new AbortController();
    const running = withToolCancellation(controller.signal, () => command('sleep 30', 35));
    const timer = setTimeout(() => controller.abort(), 250);
    try { assert.equal((await running).exitCode, 130, 'Guest cancellation failed'); }
    finally { clearTimeout(timer); }
    assert.equal((await command('printf recovered')).stdout, 'recovered', 'Guest failed to recover after cancellation');
    const bounded = await command('python3 -c "print(\'x\'*5000000)"');
    assert.equal(bounded.exitCode, 125, 'Output limit failed');
  });
  // This flag is an explicit operator opt-in to perform one public HTTPS request.
  if (process.argv.includes('--with-network')) {
    await bridge.withSkillWorkspace(workspace, skill, async paths => {
      const online = await bridge.runCommand(
        `python3 -c 'import urllib.request; print(urllib.request.urlopen("https://example.com", timeout=15).status)'`,
        paths.workspaceRoot, 25, { network: true });
      assert.equal(online.exitCode, 0, online.stderr);
      assert.equal(online.stdout.trim(), '200', 'Guest HTTPS failed');
      assert.equal(manager.getStatus().state, 'stopped', 'Online guest was left running');
      const offline = await bridge.runCommand('ls /sys/class/net', paths.workspaceRoot, 5);
      assert.equal(offline.stdout.trim(), 'lo', 'Networking leaked to the next offline command');
    });
    console.log('PASS: guest DNS + TLS + public HTTPS, online guest teardown, next command offline.');
  }
  assert.equal(await fs.readFile(path.join(workspace, 'created.txt'), 'utf8'), 'hello');
  console.log('PASS: real guest boot, skill artifact, RW workspace, RO skill, immutable guest, unshared host path, disabled network, timeout, cancellation, recovery, bounded output.');
} finally {
  await manager.stop();
  await fs.rm(temporary, { recursive: true, force: true });
}
