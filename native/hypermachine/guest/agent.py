#!/usr/bin/env python3
"""Host-only vsock service. Boot/mount control never runs inside command processes."""
import codecs
import errno
import json
import math
import os
import pathlib
import re
import selectors
import select
import sys
import signal
import socket
import subprocess
import threading
import time
import uuid

MAX_REQUEST = 1024 * 1024
MAX_OUTPUT = 4 * 1024 * 1024
MAX_TIMEOUT = 3600
PORT = 52
WRITE_TIMEOUT = 30
# Mirrors NativeSharePolicy (TypeScript) and RunnerConfiguration (Swift); tests/share-vectors.json pins all three.
MAX_TAG_LENGTH = 31


def receive_request(conn):
    data = bytearray()
    conn.settimeout(10)
    while b"\n" not in data:
        chunk = conn.recv(16384)
        if not chunk:
            raise ValueError("Request ended before its newline.")
        data.extend(chunk)
        if len(data) > MAX_REQUEST:
            raise ValueError("Request exceeds 1 MiB.")
    line, remainder = bytes(data).split(b"\n", 1)
    if remainder.strip():
        raise ValueError("Only one request is allowed per connection.")
    request = json.loads(line)
    if not isinstance(request, dict):
        raise ValueError("Expected a JSON object.")
    return request


_request_context = threading.local()
CGROUP_ROOT = pathlib.Path('/sys/fs/cgroup')


def send(conn, **frame):
    # Echo the host's request id so a late frame from a cancelled command is never taken for another's reply.
    request_id = getattr(_request_context, 'request_id', None)
    if request_id is not None:
        frame['id'] = request_id
    conn.sendall((json.dumps(frame, ensure_ascii=True) + "\n").encode())


def command_limits():
    """Derive per-command cgroup limits from this guest's own resources instead of fixed constants."""
    total_kib = 0
    for line in pathlib.Path('/proc/meminfo').read_text().splitlines():
        if line.startswith('MemTotal:'):
            total_kib = int(line.split()[1])
            break
    cpus = os.cpu_count() or 1
    # Leave a quarter of memory and one CPU-worth of headroom for the privileged control service.
    memory = max(256 * 1024 * 1024, total_kib * 1024 * 3 // 4)
    return dict(memory=memory, cpu_quota=max(1, cpus) * 100000, pids=128)


def remove_cgroup(cgroup):
    """rmdir can briefly report EBUSY while killed tasks are still being reaped."""
    for attempt in range(20):
        try:
            cgroup.rmdir()
            return
        except FileNotFoundError:
            return
        except OSError as error:
            if error.errno != errno.EBUSY or attempt == 19:
                raise
            time.sleep(0.05)


def validate_mounts(mounts, allow_sources=False):
    if not isinstance(mounts, list) or len(mounts) > 16:
        raise ValueError("Invalid mount list.")
    result, tags, paths = [], set(), []
    forbidden = ("/proc", "/sys", "/dev", "/run", "/etc", "/usr", "/bin", "/sbin", "/lib", "/opt")
    for mount in mounts:
        if not isinstance(mount, dict):
            raise ValueError("Invalid mount descriptor.")
        tag, target, read_only = mount.get("tag"), mount.get("guestPath"), mount.get("readOnly")
        if not isinstance(tag, str) or not re.fullmatch(r"[A-Za-z0-9_-]{1,%d}" % MAX_TAG_LENGTH, tag) or tag in tags:
            raise ValueError("Invalid or duplicate share tag.")
        if not isinstance(target, str) or not target.startswith("/") or "\x00" in target or "\r" in target or "\n" in target or "\\" in target:
            raise ValueError("Invalid guest mount path.")
        # POSIX normpath preserves a leading "//", which the host policy rejects; keep both sides identical.
        if os.path.normpath(target) != target or target.startswith("//") or target in ("/", "/tmp", "/mnt", "/mnt/flexcrew"):
            raise ValueError("Unsafe guest mount path.")
        if any(target == root or target.startswith(root + "/") for root in forbidden):
            raise ValueError("Mount would hide guest system files.")
        if any(target == root or target.startswith(root + "/") or root.startswith(target + "/") for root in paths):
            raise ValueError("Overlapping mounts are not permitted.")
        if type(read_only) is not bool:
            raise ValueError("Mount mode must be explicit.")
        tags.add(tag)
        paths.append(target)
        item = dict(tag=tag, guestPath=target, readOnly=read_only)
        if allow_sources:
            source = mount.get('source')
            if not isinstance(source, str) or not re.match(r'^[A-Za-z]:[\\/].+', source) or len(source) > 4096 or any(char in source for char in ('\x00', '\n', '\r')):
                raise ValueError('WSL shares require a specific Windows directory source.')
            item['source'] = source
        elif 'source' in mount:
            raise ValueError('Host source paths are unsupported by this transport.')
        result.append(item)
    return result


def verify_mount(mount, filesystem='virtiofs'):
    """Read kernel evidence rather than trusting a marker file in the workspace."""
    requested_filesystem = filesystem
    escape = lambda value: value.replace("\\", "\\134").replace(" ", "\\040").replace("\t", "\\011")
    target = escape(mount["guestPath"])
    for line in pathlib.Path("/proc/self/mountinfo").read_text().splitlines():
        before, after = line.split(" - ", 1)
        fields, filesystem = before.split(), after.split()
        if fields[4] == target:
            expected_type = '9p' if 'source' in mount else requested_filesystem
            expected_source = mount.get('source', mount['tag'])
            if filesystem[0] not in (('9p', 'drvfs') if 'source' in mount else (expected_type,)) or filesystem[1] != escape(expected_source):
                raise ValueError("Share filesystem or source does not match the requested export.")
            if ("ro" in fields[5].split(",")) != mount["readOnly"]:
                raise ValueError("Share has the wrong access mode.")
            return
    raise ValueError("Requested share is not mounted.")


class GuestService:
    def __init__(self, filesystem='virtiofs', network=None, after_mounts=None):
        self.filesystem = filesystem
        self.after_mounts = after_mounts
        self.mounts = None
        self.network = "flexcrew.network=nat" in pathlib.Path("/proc/cmdline").read_text().split() if pathlib.Path("/proc/cmdline").exists() else False
        if network is not None:
            self.network = network
        self.lock = threading.Lock()

    def bootstrap(self, mounts):
        mounts = validate_mounts(mounts, allow_sources=self.filesystem == 'drvfs')
        if self.mounts is not None:
            if mounts != self.mounts:
                raise ValueError("Mount changes require a new VM boot.")
            return
        for mount in mounts:
            target = pathlib.Path(mount["guestPath"])
            target.mkdir(parents=True, exist_ok=True)
            if str(target.resolve()) != str(target):
                raise ValueError("Guest mount targets cannot traverse symlinks.")
            mode = 'ro,nodev,nosuid' if mount['readOnly'] else 'rw,nodev,nosuid'
            if self.filesystem == '9p':
                mode += ',trans=virtio,version=9p2000.L,msize=262144,cache=none'
            subprocess.run(['/bin/mount', '-t', self.filesystem, '-o', mode, mount.get('source', mount['tag']), str(target)], check=True, timeout=10, capture_output=True)
            verify_mount(mount, self.filesystem)
        if self.after_mounts:
            self.after_mounts()
        self.mounts = mounts

    def handle(self, conn):
        """One command at a time; each connection owns its child process and cancellation."""
        try:
            _request_context.request_id = None
            request = receive_request(conn)
            request_id = request.get('id')
            _request_context.request_id = request_id if isinstance(request_id, int) and not isinstance(request_id, bool) else None
            if request.get('op') == 'cancel':
                # A cancel that raced a command's completion has nothing to stop; answering would
                # produce a frame for no pending request.
                return
            if request.get('op') == 'health':
                if self.mounts is None:
                    raise ValueError('Guest has not been configured.')
                for mount in self.mounts:
                    verify_mount(mount, self.filesystem)
                send(conn, exitCode=0, protocolVersion=1, ready=True, mounts=self.mounts, network=self.network)
                return
            if not self.lock.acquire(timeout=10):
                raise ValueError("Guest is busy.")
            try:
                operation = request.get("op", "exec")
                if operation == "bootstrap":
                    self.bootstrap(request.get("mounts", []))
                    send(conn, exitCode=0, protocolVersion=1, ready=True, mounts=self.mounts, network=self.network)
                elif operation == "exec":
                    self.execute(conn, request)
                else:
                    raise ValueError("Unknown guest operation.")
            finally:
                self.lock.release()
        except Exception as error:  # noqa: BLE001 - one malformed request must never take down the control service
            if not isinstance(error, (ValueError, OSError, subprocess.SubprocessError)):
                print('Unexpected guest error: %r' % (error,), file=sys.stderr, flush=True)
            try:
                send(conn, exitCode=1, stderr=str(error)[:2048])
            except Exception:  # noqa: BLE001
                pass
        finally:
            conn.close()

    def validate_execution(self, request):
        if self.mounts is None:
            raise ValueError("Guest has not completed mount readiness checks.")
        if request.get("mounts", []) != self.mounts:
            raise ValueError("Command mount configuration differs from this boot.")
        network = request.get("network", False)
        if type(network) is not bool or (network and not self.network):
            raise ValueError("Internet access requires an explicitly online guest boot.")
        command, cwd, env = request.get("cmd"), request.get("cwd", "/tmp"), request.get("env", {})
        timeout = request.get("timeoutSec", 30)
        if not isinstance(command, str) or not command or len(command.encode()) > 262144 or "\x00" in command:
            raise ValueError("Invalid command.")
        if type(timeout) not in (int, float) or not math.isfinite(timeout) or not 0 < timeout <= MAX_TIMEOUT:
            raise ValueError("Invalid command timeout.")
        if not isinstance(env, dict) or len(env) > 100 or any(not isinstance(key, str) or not re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]*", key) or not isinstance(value, str) or "\x00" in value or len(value) > 8192 for key, value in env.items()):
            raise ValueError("Invalid guest environment.")
        if not isinstance(cwd, str) or not cwd.startswith("/") or "\x00" in cwd:
            raise ValueError("Invalid working directory.")
        cwd = str(pathlib.Path(cwd).resolve(strict=True))
        allowed = [str(pathlib.Path('/tmp').resolve())] + [mount["guestPath"] for mount in self.mounts]
        if not any(cwd == root or cwd.startswith(root + "/") for root in allowed):
            raise ValueError("Working directory is outside the configured workspace.")
        masks = request.get("maskPaths", [])
        writable = [mount["guestPath"] for mount in self.mounts if not mount["readOnly"]]
        if not isinstance(masks, list) or len(masks) > 100:
            raise ValueError("Invalid protected path list.")
        for mask in masks:
            if not isinstance(mask, str) or not mask.startswith("/") or os.path.normpath(mask) != mask or "\x00" in mask:
                raise ValueError("Invalid protected path.")
            if not any(mask.startswith(root + "/") for root in writable):
                raise ValueError("Protected paths must be inside the writable workspace.")
            if os.path.exists(mask) and str(pathlib.Path(mask).resolve()) != mask:
                raise ValueError("Protected paths cannot traverse guest symlinks.")
        return dict(cmd=command, cwd=cwd, env=env, maskPaths=masks, network=network), timeout

    def execute(self, conn, request):
        options, timeout = self.validate_execution(request)
        # Keep a runaway command from starving the privileged control service.
        cgroup = CGROUP_ROOT / ('flexcrew-' + uuid.uuid4().hex)
        cgroup.mkdir()
        process = None
        try:
            limits = command_limits()
            (cgroup / 'memory.max').write_text(str(limits['memory']))
            (cgroup / 'memory.swap.max').write_text('0')
            (cgroup / 'pids.max').write_text(str(limits['pids']))
            (cgroup / 'cpu.max').write_text('%d 100000' % limits['cpu_quota'])
            options['cgroup'] = str(cgroup)
            process = subprocess.Popen(["/opt/flexcrew/bin/unshare", *([] if options["network"] else ["--net"]), "--mount", "--pid", "--fork", "--mount-proc", "--", "/usr/bin/python3", "/sbin/flexcrew-exec.py"], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, start_new_session=True)
            process.stdin.write(json.dumps(options).encode())
            process.stdin.close()
            stream_process(conn, process, timeout)
        finally:
            # Kill background descendants even after a successful shell exits; always release the cgroup,
            # including when limit setup or process creation failed part-way.
            try:
                (cgroup / 'cgroup.kill').write_text('1')
            except OSError:
                pass
            if process is not None:
                try:
                    os.killpg(process.pid, signal.SIGKILL)
                except ProcessLookupError:
                    pass
                try:
                    process.wait(timeout=5)
                finally:
                    process.stdout.close()
                    process.stderr.close()
            remove_cgroup(cgroup)


def stream_process(conn, process, timeout):
    deadline, size, exit_code, reason = time.monotonic() + timeout, 0, None, ""
    decoders = {name: codecs.getincrementaldecoder("utf-8")("replace") for name in ("stdout", "stderr")}
    controls = bytearray()
    with selectors.DefaultSelector() as selector:
        selector.register(conn, selectors.EVENT_READ, "control")
        for name in ("stdout", "stderr"):
            stream = getattr(process, name)
            os.set_blocking(stream.fileno(), False)
            selector.register(stream, selectors.EVENT_READ, name)
        while len(selector.get_map()) > 1 or process.poll() is None:
            if time.monotonic() >= deadline:
                exit_code, reason = 124, "Guest command timed out."
                break
            for key, _ in selector.select(min(0.1, max(0, deadline - time.monotonic()))):
                if key.data == "control":
                    data = conn.recv(4096)
                    if not data:
                        return
                    controls.extend(data)
                    if len(controls) > 4096:
                        raise ValueError("Invalid cancellation frame.")
                    if b"\n" in controls:
                        line, remainder = controls.split(b"\n", 1)
                        frame = json.loads(line)
                        if frame.get("op") != "cancel":
                            raise ValueError("Only cancellation is allowed during execution.")
                        if frame.get("id") is not None and getattr(_request_context, "request_id", None) is not None and frame.get("id") != _request_context.request_id:
                            controls = bytearray(remainder)
                            continue
                        exit_code, reason = 130, "Guest command cancelled."
                        break
                else:
                    data = os.read(key.fileobj.fileno(), 8192)
                    if not data:
                        selector.unregister(key.fileobj)
                        tail = decoders[key.data].decode(b"", final=True)
                        if tail:
                            send(conn, **{key.data: tail})
                        continue
                    if size + len(data) > MAX_OUTPUT:
                        exit_code, reason = 125, "Guest output exceeded 4 MiB."
                        break
                    size += len(data)
                    send(conn, **{key.data: decoders[key.data].decode(data)})
            if exit_code is not None:
                break
        if exit_code is None:
            try:
                exit_code = process.wait(timeout=max(0.01, deadline - time.monotonic()))
            except subprocess.TimeoutExpired:
                exit_code, reason = 124, "Guest command timed out."
        try:
            os.killpg(process.pid, signal.SIGKILL)
        except ProcessLookupError:
            pass
        process.wait(timeout=5)
        send(conn, exitCode=exit_code, stderr=reason)


class StreamConnection:
    """Socket-like facade for private pipes/VirtIO serial, shared by all native guests."""
    def __init__(self, reader, writer):
        self.reader, self.writer = reader, writer
        self.timeout = None
        self.eof = False

    def fileno(self):
        return self.reader

    def settimeout(self, timeout):
        self.timeout = timeout

    def recv(self, limit):
        if self.timeout is not None and not select.select([self.reader], [], [], self.timeout)[0]:
            raise TimeoutError('Native guest request stalled.')
        try:
            data = os.read(self.reader, limit)
        except OSError as error:
            if error.errno != errno.EIO:
                raise
            data = b''  # A disconnected VirtIO serial host is EOF, not a new request.
        if not data:
            self.eof = True
        return data

    def sendall(self, data):
        while data:
            # A host that stopped reading must not freeze the service (and its command deadline) in a blocking write.
            if not select.select([], [self.writer], [], WRITE_TIMEOUT)[1]:
                self.eof = True
                raise TimeoutError('Native guest channel is not draining.')
            try:
                count = os.write(self.writer, data)
            except OSError:
                self.eof = True
                raise
            if count == 0:
                self.eof = True
                raise BrokenPipeError("Native guest channel closed.")
            data = data[count:]

    def close(self):
        pass  # A completed request does not close the private process channel.


def serve_stream(service, reader, writer):
    connection = StreamConnection(reader, writer)
    while not connection.eof:
        connection.settimeout(None)
        if not select.select([reader], [], [], None)[0]:
            continue
        service.handle(connection)


def main():
    if '--serial' in sys.argv:
        cmdline = pathlib.Path('/proc/cmdline').read_text().split()
        if 'flexcrew.shares=9p' not in cmdline:
            raise ValueError('Serial guests require explicit 9p shares.')
        device = next((entry.parent.name for entry in pathlib.Path('/sys/class/virtio-ports').glob('*/name') if entry.read_text().strip() == 'org.flexcrew.control'), None)
        if not device:
            raise ValueError('Private guest serial port is missing.')
        fd = os.open('/dev/' + device, os.O_RDWR)
        serve_stream(GuestService(filesystem='9p'), fd, fd)
        return
    service = GuestService()
    server = socket.socket(socket.AF_VSOCK, socket.SOCK_STREAM)
    server.bind((socket.VMADDR_CID_ANY, PORT))
    server.listen(8)
    while True:
        conn, address = server.accept()
        if address[0] != socket.VMADDR_CID_HOST:
            conn.close()
            continue
        threading.Thread(target=service.handle, args=(conn,), daemon=True).start()


if __name__ == "__main__":
    main()
