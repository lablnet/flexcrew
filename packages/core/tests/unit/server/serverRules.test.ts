import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import {
  ServerInputError, absolutePath, grepPattern, lineCount, packageName, packageNames, sinceValue, unitName,
} from '../../../src/services/server/serverInput.js';
import { isProtectedFromWriting, isSecretPath, maskSecrets } from '../../../src/services/server/serverSecrets.js';
import { PACKAGE_ACTIONS, PACKAGE_MANAGERS, packageCommand, parsePackageManager } from '../../../src/services/server/packageManagers.js';
import {
  OVERVIEW_SECTIONS, SERVER_FILE_LIMIT_BYTES, backupPath, logsLine, overviewLine, processesLine, readFileLine, serviceLine, withSudo, writeFileLine,
} from '../../../src/services/server/serverCommands.js';
import { formatBytes, formatDuration, parseDisks, splitSections, summarizeOverview } from '../../../src/services/server/serverParsers.js';
import { SUDO_NEEDS_PASSWORD, describeFailure } from '../../../src/services/server/serverShell.js';

const HOSTILE = ['-rf', '--help', 'a;rm -rf /', '$(id)', '`id`', 'a\nb', 'a b', 'a|b', '', '../x'];

describe('server input checks', () => {
  it('accepts real unit names and refuses anything that could be an option or shell syntax', () => {
    for (const ok of ['nginx', 'nginx.service', 'getty@tty1.service', 'docker.socket', 'sys-kernel-debug.mount', 'user@1000.service']) expect(unitName(ok)).toBe(ok);
    for (const bad of [...HOSTILE, 5, undefined]) expect(() => unitName(bad)).toThrow(ServerInputError);
  });

  it('accepts package names with versions and refuses options', () => {
    for (const ok of ['nginx', 'postgresql-16', 'python3.12', 'nginx=1.24.0-1', 'bookworm-backports/nginx', 'g++', 'libc6:amd64']) expect(packageName(ok)).toBe(ok);
    for (const bad of HOSTILE) expect(() => packageName(bad)).toThrow(ServerInputError);
    expect(packageNames(['nginx', 'nginx', 'curl'])).toEqual(['nginx', 'curl']);
    expect(() => packageNames([])).toThrow(/at least one/);
    expect(() => packageNames(Array.from({ length: 21 }, (_, i) => `p${i}`))).toThrow(/at most 20/);
  });

  it('takes only clean absolute paths', () => {
    expect(absolutePath('/etc/nginx/nginx.conf')).toBe('/etc/nginx/nginx.conf');
    for (const bad of ['etc/x', '/etc/../shadow', '/etc//x', '/etc/x/', '/', '/a\nb', `/${'a'.repeat(1100)}`, '-x']) expect(() => absolutePath(bad)).toThrow(ServerInputError);
  });

  it('takes journald times in the forms the agent is told about', () => {
    for (const ok of ['today', 'yesterday', '2 hours ago', '1 day ago', '30 minutes ago', '2026-12-01', '2026-12-01 14:00', '2026-12-01T14:00:05']) expect(sinceValue(ok)).toBe(ok);
    for (const bad of ['now; reboot', '2 fortnights ago', '-1 hour ago', 'yester day', 'today\nreboot']) expect(() => sinceValue(bad)).toThrow(ServerInputError);
  });

  it('bounds patterns and line counts', () => {
    expect(grepPattern('out of memory|OOM')).toBe('out of memory|OOM');
    expect(() => grepPattern('a\nb')).toThrow();
    expect(() => grepPattern('x'.repeat(201))).toThrow();
    expect(lineCount(undefined)).toBe(200);
    expect(lineCount(99999)).toBe(2000);
    for (const bad of [0, -1, 1.5, '10']) expect(() => lineCount(bad)).toThrow(ServerInputError);
  });
});

describe('secrets on a server', () => {
  it('refuses private keys and password stores, not their public halves', () => {
    for (const secret of ['/etc/shadow', '/etc/gshadow', '/etc/ssl/private/site.key', '/home/me/.ssh/id_ed25519', '/root/.ssh/id_rsa',
      '/etc/ssh/ssh_host_ed25519_key', '/srv/app/tls.key', '/home/me/.git-credentials', '/root/.pgpass', '/proc/123/environ', '/proc/self/environ', '/proc/1/task/1/environ']) {
      expect(isSecretPath(secret), secret).toBe(true);
    }
    for (const fine of ['/etc/passwd', '/home/me/.ssh/id_ed25519.pub', '/etc/ssh/ssh_host_ed25519_key.pub', '/etc/ssh/sshd_config', '/var/log/syslog', '/etc/nginx/nginx.conf', '/home/me/.ssh/authorized_keys']) {
      expect(isSecretPath(fine), fine).toBe(false);
    }
  });

  it('never writes the files that decide who can log in or use sudo', () => {
    for (const file of ['/etc/sudoers', '/etc/sudoers.d/90-me', '/etc/passwd', '/etc/group', '/etc/shadow']) expect(isProtectedFromWriting(file), file).toBe(true);
    expect(isProtectedFromWriting('/etc/nginx/nginx.conf')).toBe(false);
  });

  it('masks credential values, private keys, URL passwords and authorization headers', () => {
    const text = [
      'DB_HOST=db.local',
      'DB_PASSWORD=hunter2',
      'export API_KEY="abc123"',
      'client_secret: shhh',
      'requirepass = redispass',
      '2026-12-01 GET /login?user=bob&password=letmein&next=/',
      'url = postgres://app:s3cret@db.local:5432/app',
      'Authorization: Bearer eyJhbGciOi',
      '-----BEGIN OPENSSH PRIVATE KEY-----',
      'AAAAB3NzaC1yc2E',
      '-----END OPENSSH PRIVATE KEY-----',
      'max_connections = 100',
    ].join('\n');
    const masked = maskSecrets(text);
    for (const secret of ['hunter2', 'abc123', 'shhh', 'redispass', 'letmein', 's3cret', 'eyJhbGciOi', 'AAAAB3NzaC1yc2E']) expect(masked, secret).not.toContain(secret);
    expect(masked).toContain('DB_HOST=db.local');
    expect(masked).toContain('DB_PASSWORD=[hidden]');
    expect(masked).toContain('user=bob');
    expect(masked).toContain('postgres://app:[hidden]@db.local');
    expect(masked).toContain('[private key hidden]');
    expect(masked).toContain('max_connections = 100');
  });

  it('masks credentials in JSON, PHP, Laravel arrays, YAML and XML too', () => {
    const text = [
      '{ "database": { "password": "jsonpass", "port": 5432, "api_key": "jsonkey" } }',
      "define('DB_PASSWORD', 'phppass');",
      "'password' => 'arraypass',",
      'smtp_password: yamlpass',
      '<password>xmlpass</password><user>bob</user>',
      'token=abc&next=/',
    ].join('\n');
    const masked = maskSecrets(text);
    for (const secret of ['jsonpass', 'jsonkey', 'phppass', 'arraypass', 'yamlpass', 'xmlpass']) expect(masked, secret).not.toContain(secret);
    expect(masked).toContain('"port": 5432');
    expect(masked).toContain('<user>bob</user>');
    expect(masked).toContain('<password>[hidden]</password>');
  });
});

describe('package managers', () => {
  it('reads the detected manager and nothing else', () => {
    expect(parsePackageManager('apt-get\n')).toBe('apt-get');
    expect(parsePackageManager('brew')).toBeNull();
    expect(parsePackageManager('')).toBeNull();
  });

  it('has a non-interactive command for every manager and action, with names quoted', () => {
    for (const manager of PACKAGE_MANAGERS) {
      for (const action of PACKAGE_ACTIONS) {
        const line = packageCommand(manager, action, ['nginx'], 'nginx');
        if (manager === 'pacman' && action === 'upgrade') { expect(line).toBeNull(); continue; }
        expect(line, `${manager} ${action}`).toBeTruthy();
        if (action === 'install' || action === 'remove') expect(line).toContain("'nginx'");
      }
    }
    expect(packageCommand('apt-get', 'install', ['nginx', 'curl'])).toBe("apt-get update -q && DEBIAN_FRONTEND=noninteractive apt-get install -y -q 'nginx' 'curl'");
    expect(packageCommand('dnf', 'remove', ['httpd'])).toBe("dnf remove -y -q 'httpd'");
    expect(packageCommand('pacman', 'upgrade', [])).toBe('pacman -Syu --noconfirm');
    expect(packageCommand('apt-get', 'upgrade', [])).toContain('apt-get upgrade -y');
    expect(packageCommand('dnf', 'updates')).toContain('[ "$c" = 100 ] && exit 0');
  });
});

describe('server command lines', () => {
  it('prints every overview section and changes nothing', () => {
    const line = overviewLine();
    for (const section of OVERVIEW_SECTIONS) expect(line).toContain(`echo '### ${section}'`);
    expect(line).not.toMatch(/\b(restart|install|rm |kill)\b/);
  });

  it('reads logs from a unit or a file, filtered after the window is taken', () => {
    expect(logsLine({ source: { unit: 'nginx' }, lines: 50 })).toContain("journalctl -u 'nginx' --no-pager -o short-iso -n 50");
    const since = logsLine({ source: { unit: 'nginx' }, lines: 50, since: '1 hour ago', pattern: 'error|crit' });
    expect(since).toContain("-n all --since '1 hour ago' | grep -E -i -e 'error|crit' | tail -n 50");
    expect(logsLine({ source: { file: '/var/log/app.log' }, lines: 20, pattern: "it's" })).toContain(`grep -E -i -e 'it'\\''s' | tail -n 20`);
    expect(logsLine({ source: { file: '/var/log/app.log' }, lines: 20 })).toContain("tail -n 20 -- '/var/log/app.log'");
  });

  it('runs a whole line under sudo without a prompt', () => {
    expect(withSudo("systemctl restart -- 'nginx'", true)).toBe(`sudo -n sh -c 'systemctl restart -- '\\''nginx'\\'''`);
    expect(withSudo('id', false)).toBe('id');
  });

  it('reports a service state after changing it and keeps the exit code', () => {
    expect(serviceLine('restart', 'nginx')).toContain("systemctl restart -- 'nginx'; c=$?;");
    expect(serviceLine('restart', 'nginx')).toMatch(/exit \$c$/);
    expect(serviceLine('status', 'nginx')).toContain('systemctl status --no-pager -l -n 20');
  });

  it('keeps the process list header when filtering', () => {
    expect(processesLine({ sort: 'memory', limit: 10, filter: 'node', ports: false })).toContain('--sort=-rss');
    expect(processesLine({ sort: 'cpu', limit: 5, ports: true })).toContain("echo '### ports'");
  });

  it('keeps backups in a folder of the home, never beside the file (services load whole folders), named after the path and time', () => {
    expect(backupPath('/etc/nginx/nginx.conf', new Date('2026-12-02T09:08:07.123Z'), '/home/deploy')).toBe('/home/deploy/.flexcrew-backups/etc%nginx%nginx.conf.20261202-090807');
  });
});

// These run the real lines through this computer's POSIX shell (Git Bash on Windows).
const hasSh = spawnSync('sh', ['-c', 'mktemp --version >/dev/null 2>&1 || command -v mktemp'], { encoding: 'utf8' }).status === 0;
const sh = (line: string, input?: string) => spawnSync('sh', ['-c', line], { input, encoding: 'utf8' });

describe.skipIf(!hasSh)('server file lines in a real shell', () => {
  const folder = () => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'server-file-'))).replace(/\\/g, '/');

  it('backs up the old file, writes the new one and keeps its mode', () => {
    const dir = folder();
    const file = `${dir}/site.conf`;
    fs.writeFileSync(file, 'old\n');
    fs.chmodSync(file, 0o640);
    const backup = `${dir}/home/.flexcrew-backups/site.conf.1`;
    const result = sh(writeFileLine(file, backup), 'new\n');
    expect(result.status, result.stderr).toBe(0);
    expect(fs.readFileSync(file, 'utf8')).toBe('new\n');
    expect(fs.readFileSync(backup, 'utf8')).toBe('old\n');
    if (process.platform !== 'win32') expect(fs.statSync(file).mode & 0o777).toBe(0o640);
    expect(fs.readdirSync(dir).filter(name => name.startsWith('.flexcrew-'))).toEqual([]);
    expect(fs.readdirSync(dir).sort()).toEqual(['home', 'site.conf'], 'Nothing is left beside the file');
  });

  it('creates a new file and refuses a folder that does not exist', () => {
    const dir = folder();
    expect(sh(writeFileLine(`${dir}/new.conf`, null), 'made\n').status).toBe(0);
    expect(fs.readFileSync(`${dir}/new.conf`, 'utf8')).toBe('made\n');
    const missing = sh(writeFileLine(`${dir}/nope/x.conf`, null), 'x');
    expect(missing.status).toBe(2);
    expect(missing.stderr).toContain('folder does not exist');
  });

  it('reads a file, and refuses a large one or one that is not there', () => {
    const dir = folder();
    fs.writeFileSync(`${dir}/small.txt`, 'hello\n');
    expect(sh(readFileLine(`${dir}/small.txt`)).stdout).toBe('hello\n');
    fs.writeFileSync(`${dir}/big.txt`, Buffer.alloc(SERVER_FILE_LIMIT_BYTES + 1, 97));
    expect(sh(readFileLine(`${dir}/big.txt`)).status).toBe(3);
    expect(sh(readFileLine(`${dir}/none.txt`)).status).toBe(2);
  });

  it('reads the tail of a log file through a pattern', () => {
    const dir = folder();
    fs.writeFileSync(`${dir}/app.log`, 'ok 1\nERROR one\nok 2\nerror two\nok 3\n');
    expect(sh(logsLine({ source: { file: `${dir}/app.log` }, lines: 1, pattern: 'error' })).stdout).toBe('error two\n');
    expect(sh(logsLine({ source: { file: `${dir}/app.log` }, lines: 2 })).stdout).toBe('error two\nok 3\n');
  });
});

describe('overview summary', () => {
  const output = [
    '### os', 'PRETTY_NAME="Ubuntu 22.04.4 LTS"', 'NAME="Ubuntu"',
    '### kernel', 'Linux 5.15.0-91-generic x86_64',
    '### user', 'deploy',
    '### uptime', '273600.52 1000.00',
    '### load', '0.42 0.30 0.21 1/180 9999',
    '### memory', 'MemTotal:        4000000 kB', 'MemAvailable:    1000000 kB', 'SwapTotal:       0 kB', 'SwapFree:        0 kB',
    '### disk', 'Filesystem 1024-blocks Used Available Capacity Mounted on', '/dev/sda1 25000000 23000000 2000000 92% /', 'tmpfs 400000 0 400000 0% /run', '/dev/sdb1 100000000 10000000 90000000 10% /data',
    '### init', 'systemd',
    '### packages', 'apt-get',
    '### failed', 'php8.1-fpm.service loaded failed failed The PHP 8.1 FastCGI Process Manager',
    '### ports', 'tcp LISTEN 0 511 0.0.0.0:80 0.0.0.0:* users:(("nginx",pid=1,fd=6))',
  ].join('\n');

  it('summarizes what matters, fullest disk first', () => {
    const summary = summarizeOverview('Web box', output);
    expect(summary).toContain('Machine: Web box');
    expect(summary).toContain('System: Ubuntu 22.04.4 LTS, Linux 5.15.0-91-generic x86_64');
    expect(summary).toContain('Signed in as: deploy');
    expect(summary).toContain('Up: 3 days 4 hours, load 0.42 0.30 0.21');
    expect(summary).toMatch(/Memory: 2\.9 GB used of 3\.8 GB \(75%\)/);
    expect(summary).toMatch(/Disks: \/ 92% .*; \/data 10%/);
    expect(summary).not.toContain('/run');
    expect(summary).toContain('Init system: systemd');
    expect(summary).toContain('Package manager: apt-get');
    expect(summary).toContain('Failed services: php8.1-fpm.service');
    expect(summary).toContain('0.0.0.0:80');
  });

  it('leaves out WSL drives, kernel mounts and virtual filesystems, with or without a type column', () => {
    const typed = [
      'Filesystem Type 1024-blocks Used Available Capacity Mounted on',
      '/dev/sdb ext4 99148 99148 0 100% /usr/src/linux-headers-6.18-WSL2',
      'drivers 9p 498957308 481778768 17178540 97% /usr/lib/wsl/drivers',
      '/dev/sdd ext4 1055762868 1538264 1000521132 1% /',
      'C:\\ 9p 498957308 481778768 17178540 97% /mnt/c',
      'none tmpfs 4046216 580 4045636 1% /run',
    ].join('\n');
    expect(parseDisks(typed).map(disk => disk.mount)).toEqual(['/']);
    const untyped = ['Filesystem 1024-blocks Used Available Capacity Mounted on', 'C:\\ 498957308 481778768 17178540 97% /mnt/c', '/dev/sda1 1000 500 500 50% /'].join('\n');
    expect(parseDisks(untyped).map(disk => disk.mount)).toEqual(['/']);
  });

  it('says unknown instead of guessing when sections are missing', () => {
    const summary = summarizeOverview('Tiny', '### kernel\nLinux 6.1 aarch64\n### init\nbusybox');
    expect(summary).toContain('Memory: unknown');
    expect(summary).toContain('Disks: unknown');
    expect(summary).toContain('Package manager: none found');
    expect(summary).toContain('Failed services: not checked (no systemd)');
  });

  it('formats sizes and durations', () => {
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(formatDuration(59)).toBe('less than a minute');
    expect(formatDuration(3_660)).toBe('1 hour 1 minute');
    expect(splitSections('junk\n### os\nx\n### nope\ny').os).toBe('x\n### nope\ny');
    expect(parseDisks(undefined)).toEqual([]);
  });
});

describe('failures in words', () => {
  it('explains sudo, permissions, time-outs and connection problems', () => {
    expect(describeFailure({ code: 0, stdout: '', stderr: '' }, 'box')).toBeNull();
    expect(describeFailure({ code: 1, stdout: '', stderr: 'sudo: a password is required\n' }, 'box')).toBe(SUDO_NEEDS_PASSWORD);
    expect(describeFailure({ code: 1, stdout: '', stderr: 'Failed to restart nginx.service: Access denied' }, 'box')).toContain('sudo: true');
    expect(describeFailure({ code: 124, stdout: '', stderr: '' }, 'box')).toContain('took too long on box');
    expect(describeFailure({ code: 255, stdout: '', stderr: 'ssh: connect to host x port 22: Connection refused' }, 'box')).toContain('could not be reached');
    expect(describeFailure({ code: 3, stdout: '', stderr: '' }, 'box')).toContain('exit code 3');
  });
});
