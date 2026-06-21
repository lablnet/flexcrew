#!/usr/bin/env python3
"""Dedicated WSL2 bootstrap. Never adopts another distribution or auto-shares a drive."""
import configparser
import pathlib
import subprocess
import sys
import uuid


def check_configuration():
    configuration = configparser.ConfigParser()
    configuration.read('/etc/wsl.conf')
    for section, key in [('automount', 'enabled'), ('automount', 'mountFsTab'), ('interop', 'enabled'), ('interop', 'appendWindowsPath')]:
        if configuration.getboolean(section, key, fallback=True):
            raise ValueError('WSL runtime must disable automatic drives, fstab and Windows interoperability.')
    for filename in ('/opt/flexcrew/bin/unshare', '/opt/flexcrew/bin/setpriv', '/opt/flexcrew/bin/tini', '/sbin/flexcrew-exec.py'):
        if not pathlib.Path(filename).is_file():
            raise ValueError('Missing native guest runtime component: ' + filename)
    if 'microsoft' not in pathlib.Path('/proc/sys/kernel/osrelease').read_text().lower():
        raise ValueError('This runtime requires WSL2.')


def run(*args):
    subprocess.run(list(args), check=True, timeout=15, stdout=subprocess.DEVNULL)


def isolate_inherited_mounts():
    resolver = pathlib.Path('/etc/resolv.conf')
    dns = resolver.read_bytes()[:16384] if resolver.exists() else b''
    run('/bin/mount', '--make-rprivate', '/')
    # Replace inherited host integration trees inside this private mount namespace.
    for directory in ('/mnt', '/run', '/tmp'):
        pathlib.Path(directory).mkdir(parents=True, exist_ok=True)
        run('/bin/mount', '-t', 'tmpfs', '-o', 'nosuid,nodev,mode=' + ('1777' if directory == '/tmp' else '755'), 'tmpfs', directory)
    # WSL often points resolv.conf into /mnt/wsl, which was deliberately hidden above.
    # Retain only the DNS text, never the inherited host-integration mount.
    if dns:
        destination = resolver.resolve(strict=False)
        if not destination.exists():
            destination.parent.mkdir(parents=True, exist_ok=True)
            destination.touch()
        private_dns = pathlib.Path('/run/flexcrew-resolv.conf')
        private_dns.write_bytes(dns)
        run('/bin/mount', '--bind', str(private_dns), str(resolver))
        run('/bin/mount', '-o', 'remount,bind,ro', str(resolver))
    run('/bin/mount', '-t', 'sysfs', 'sysfs', '/sys')
    cgroup = pathlib.Path('/sys/fs/cgroup')
    cgroup.mkdir(parents=True, exist_ok=True)
    if not (cgroup / 'cgroup.controllers').exists():
        run('/bin/mount', '-t', 'cgroup2', '-o', 'nosuid,nodev,noexec', 'cgroup2', str(cgroup))
    (cgroup / 'cgroup.subtree_control').write_text('+memory +pids +cpu\n')


def seal_host_integration():
    # Hide every inherited Windows filesystem except the explicitly verified shares.
    # This guards against WSL remounting drives despite wsl.conf settings.
    for target in ('/usr/lib/wsl', '/tmp/.X11-unix'):
        if pathlib.Path(target).is_dir():
            run('/bin/mount', '-t', 'tmpfs', '-o', 'ro,nosuid,nodev,noexec,size=64k', 'tmpfs', target)
    # /init is WSL's privileged mount/interop helper; it is only needed before shares are configured.
    if pathlib.Path('/init').exists():
        run('/bin/mount', '--bind', '/dev/null', '/init')
    # No command receives the control service's inherited device tree (vsock, GPU, interop sockets).
    scratch = pathlib.Path('/run/flexcrew-dev-' + uuid.uuid4().hex)
    scratch.mkdir()
    run('/bin/mount', '-t', 'tmpfs', '-o', 'nosuid,noexec,mode=755', 'tmpfs', str(scratch))
    for device in ('null', 'zero', 'random', 'urandom'):
        (scratch / device).touch()
        run('/bin/mount', '--bind', '/dev/' + device, str(scratch / device))
    run('/bin/mount', '--move', str(scratch), '/dev')
    pathlib.Path('/dev/fd').symlink_to('/proc/self/fd')
    for name, descriptor in [('stdin', 0), ('stdout', 1), ('stderr', 2)]:
        pathlib.Path('/dev/' + name).symlink_to('/proc/self/fd/' + str(descriptor))


if __name__ == '__main__':
    import importlib.util
    spec = importlib.util.spec_from_file_location('flexcrew_agent', '/sbin/flexcrew-agent.py')
    agent = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(agent)
    check_configuration()
    if '--check' in sys.argv:
        print('flexcrew-wsl-v1')
    else:
        if len(sys.argv) != 3 or sys.argv[1] != '--network' or sys.argv[2] not in ('off', 'nat'):
            raise ValueError('Expected an explicit guest network mode.')
        isolate_inherited_mounts()
        if sys.argv[2] == 'off' and any(entry.name != 'lo' for entry in pathlib.Path('/sys/class/net').iterdir()):
            raise ValueError('Offline WSL agent still has an external network interface.')
        service = agent.GuestService(filesystem='drvfs', network=sys.argv[2] == 'nat', after_mounts=seal_host_integration)
        agent.serve_stream(service, 0, 1)
