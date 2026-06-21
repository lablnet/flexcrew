import importlib.util
import json
import os
import pathlib
import signal
import socket
import subprocess
import sys
import tempfile
import threading
import time
import unittest
from unittest import mock

source = pathlib.Path(__file__).resolve().parents[1] / 'guest' / 'agent.py'
spec = importlib.util.spec_from_file_location('guest_agent', source)
agent = importlib.util.module_from_spec(spec)
spec.loader.exec_module(agent)


class MountValidationTests(unittest.TestCase):
    def test_rejects_system_roots_traversal_duplicate_and_overlapping_shares(self):
        for target in ['/', '/etc', '/etc/hidden', '/tmp', '/mnt/x/../y', '/sys/fs/cgroup', '/proc/test']:
            with self.subTest(target=target), self.assertRaises(ValueError):
                agent.validate_mounts([dict(tag='workspace', guestPath=target, readOnly=False)])
        with self.assertRaises(ValueError):
            agent.validate_mounts([dict(tag='same', guestPath='/workspace', readOnly=False), dict(tag='same', guestPath='/skill', readOnly=True)])
        with self.assertRaises(ValueError):
            agent.validate_mounts([dict(tag='one', guestPath='/workspace', readOnly=False), dict(tag='two', guestPath='/workspace/sub', readOnly=True)])

    def test_workspace_and_skill_access_modes_are_explicit(self):
        mounts = [dict(tag='workspace', guestPath='/mnt/flexcrew/workspace', readOnly=False), dict(tag='skill', guestPath='/mnt/flexcrew/skills/demo', readOnly=True)]
        self.assertEqual(agent.validate_mounts(mounts), mounts)
        with self.assertRaises(ValueError):
            agent.validate_mounts([dict(tag='workspace', guestPath='/workspace', readOnly='false')])

    def test_commands_require_bootstrap_matching_mounts_and_bounded_timeout(self):
        service = agent.GuestService()
        with self.assertRaises(ValueError):
            service.validate_execution(dict(cmd='true'))
        service.mounts = []
        for timeout in [-1, 0, float('inf'), float('nan'), True, 3601]:
            with self.subTest(timeout=timeout), self.assertRaises(ValueError):
                service.validate_execution(dict(cmd='true', cwd='/tmp', timeoutSec=timeout))
        with self.assertRaises(ValueError):
            service.validate_execution(dict(cmd='true', cwd='/etc'))
        with self.assertRaises(ValueError):
            service.validate_execution(dict(cmd='true', cwd='/tmp', maskPaths=['/etc']))
        options, timeout = service.validate_execution(dict(cmd='true', cwd='/tmp', env={'EXAMPLE': 'a=b'}))
        self.assertEqual(options['env'], {'EXAMPLE': 'a=b'})
        self.assertEqual(timeout, 30)

    def test_online_requests_require_online_boot_and_boolean_permission(self):
        service = agent.GuestService()
        service.mounts = []
        service.network = False
        for network in [True, 'true', 1, None]:
            with self.subTest(network=network), self.assertRaises(ValueError):
                service.validate_execution(dict(cmd='true', cwd='/tmp', network=network))
        service.network = True
        options, _ = service.validate_execution(dict(cmd='true', cwd='/tmp', network=True))
        self.assertTrue(options['network'])
        offline, _ = service.validate_execution(dict(cmd='true', cwd='/tmp'))
        self.assertFalse(offline['network'])

    def test_9p_and_windows_exports_require_kernel_source_and_readonly_evidence(self):
        share = dict(tag='skill', guestPath='/mnt/skill', readOnly=True)
        record = '10 1 0:20 / /mnt/skill ro,nosuid,nodev - 9p skill ro,trans=virtio\n'
        with mock.patch.object(pathlib.Path, 'read_text', return_value=record):
            agent.verify_mount(share, '9p')
            with self.assertRaises(ValueError):
                agent.verify_mount({**share, 'readOnly': False}, '9p')
            with self.assertRaises(ValueError):
                agent.verify_mount({**share, 'tag': 'different'}, '9p')
        source = 'C:\\Users\\tester\\workspace'
        windows = {**share, 'source': source}
        self.assertEqual(agent.validate_mounts([windows], allow_sources=True), [windows])
        with self.assertRaises(ValueError):
            agent.validate_mounts([windows])
        encoded = source.replace('\\', '\\134')
        record = f'10 1 0:20 / /mnt/skill ro,nosuid,nodev - 9p {encoded} ro\n'
        with mock.patch.object(pathlib.Path, 'read_text', return_value=record):
            agent.verify_mount(windows, 'drvfs')
            with self.assertRaises(ValueError):
                agent.verify_mount({**windows, 'source': 'C:\\different'}, 'drvfs')


class TransportTests(unittest.TestCase):
    def test_split_packets_and_request_limit(self):
        client, server = socket.socketpair()
        try:
            client.sendall(b'{"cmd":')
            thread = threading.Thread(target=lambda: (time.sleep(0.01), client.sendall(b'"true"}\n')))
            thread.start()
            self.assertEqual(agent.receive_request(server), {'cmd': 'true'})
            thread.join()
        finally:
            client.close(); server.close()
        oversized = mock.Mock()
        oversized.recv.return_value = b'x' * (agent.MAX_REQUEST + 1)
        with self.assertRaisesRegex(ValueError, 'exceeds'):
            agent.receive_request(oversized)

    def test_private_stdio_bootstrap_and_health_roundtrip(self):
        script = f"import importlib.util; s=importlib.util.spec_from_file_location('agent', {str(source)!r}); m=importlib.util.module_from_spec(s); s.loader.exec_module(m); m.serve_stream(m.GuestService(network=False), 0, 1)"
        process = subprocess.Popen([sys.executable, '-u', '-c', script], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        try:
            for operation in ('bootstrap', 'health'):
                process.stdin.write((json.dumps(dict(op=operation, mounts=[], network=False)) + '\n').encode())
                process.stdin.flush()
                with agent.selectors.DefaultSelector() as selector:
                    selector.register(process.stdout, agent.selectors.EVENT_READ)
                    self.assertTrue(selector.select(3), 'Private guest process did not respond')
                response = json.loads(process.stdout.readline())
                self.assertEqual(response['exitCode'], 0)
                self.assertEqual(response['mounts'], [])
                self.assertIs(response['network'], False)
            process.stdin.close()
            process.wait(timeout=3)
        finally:
            if process.poll() is None:
                process.kill()
                process.wait()
            for stream in (process.stdin, process.stdout, process.stderr):
                if not stream.closed:
                    stream.close()

    def test_streaming_timeout_cancellation_output_limit_and_eof(self):
        for command, control, timeout, expected in [
            ([sys.executable, '-c', 'print("hello")'], None, 2, 0),
            ([sys.executable, '-c', 'import time;time.sleep(10)'], None, .05, 124),
            ([sys.executable, '-c', 'import os,time;os.close(1);os.close(2);time.sleep(10)'], None, .05, 124),
            ([sys.executable, '-c', 'import time;time.sleep(10)'], b'{"op":"cancel"}\n', 2, 130),
            ([sys.executable, '-c', 'import sys;sys.stdout.write("x"*5000000)'], None, 2, 125),
        ]:
            with self.subTest(expected=expected):
                client, server = socket.socketpair()
                process = subprocess.Popen(command, stdout=subprocess.PIPE, stderr=subprocess.PIPE, start_new_session=True)
                errors = []
                def stream():
                    try:
                        # macOS's agent sandbox forbids killpg even for test children.
                        # Production Linux uses the real process-group primitive.
                        with mock.patch.object(agent.os, 'killpg', side_effect=lambda pid, sig: os.kill(pid, sig)):
                            agent.stream_process(server, process, timeout)
                    except Exception as error:
                        errors.append(error)
                    finally:
                        server.close()
                thread = threading.Thread(target=stream)
                thread.start()
                if control:
                    client.sendall(control)
                data = bytearray()
                while True:
                    chunk = client.recv(65536)
                    if not chunk:
                        break
                    data.extend(chunk)
                thread.join(3)
                try:
                    self.assertFalse(thread.is_alive())
                    self.assertEqual(errors, [])
                    frames = [json.loads(line) for line in data.splitlines()]
                    self.assertEqual(frames[-1]['exitCode'], expected)
                finally:
                    try: process.kill()
                    except ProcessLookupError: pass
                    process.wait(); process.stdout.close(); process.stderr.close(); client.close()

    def _roundtrip(self, service, request):
        client, server = socket.socketpair()
        thread = threading.Thread(target=service.handle, args=(server,))
        thread.start()
        client.sendall(json.dumps(request).encode() + b'\n')
        client.shutdown(socket.SHUT_WR)
        data = bytearray()
        while chunk := client.recv(65536):
            data.extend(chunk)
        thread.join(3)
        client.close()
        self.assertFalse(thread.is_alive())
        return [json.loads(line) for line in data.splitlines()]

    def test_frames_echo_the_request_id_so_late_frames_are_unmistakable(self):
        service = agent.GuestService(network=False)
        frames = self._roundtrip(service, {'op': 'bootstrap', 'id': 7, 'mounts': []})
        self.assertEqual([frame['id'] for frame in frames], [7])
        # A request without an id stays backward compatible and carries none.
        self.assertNotIn('id', self._roundtrip(service, {'op': 'bootstrap', 'mounts': []})[0])

    def test_stray_cancel_is_ignored_without_a_response(self):
        self.assertEqual(self._roundtrip(agent.GuestService(network=False), {'op': 'cancel', 'id': 3}), [])

    def test_unexpected_exceptions_become_error_frames_instead_of_killing_the_service(self):
        service = agent.GuestService(network=False)
        with mock.patch.object(service, 'bootstrap', side_effect=KeyError('boom')):
            frames = self._roundtrip(service, {'op': 'bootstrap', 'id': 1, 'mounts': []})
        self.assertEqual(frames[-1]['exitCode'], 1)

    def test_command_limits_follow_the_guest_resources(self):
        with mock.patch.object(pathlib.Path, 'read_text', return_value='MemTotal:        4194304 kB\n'), mock.patch.object(agent.os, 'cpu_count', return_value=4):
            limits = agent.command_limits()
        self.assertEqual(limits['memory'], 3 * 1024 ** 3)
        self.assertEqual(limits['cpu_quota'], 400000)

    def test_cgroup_removal_retries_while_busy_and_gives_up_eventually(self):
        busy = OSError(16, 'busy')
        cgroup = mock.Mock()
        cgroup.rmdir.side_effect = [busy, busy, None]
        with mock.patch.object(agent.time, 'sleep'):
            agent.remove_cgroup(cgroup)
        self.assertEqual(cgroup.rmdir.call_count, 3)
        cgroup.rmdir.side_effect = busy
        with mock.patch.object(agent.time, 'sleep'), self.assertRaises(OSError):
            agent.remove_cgroup(cgroup)


class ShareVectorTests(unittest.TestCase):
    """The same vectors drive the TypeScript host policy; the Swift runner's tag rule is checked textually."""
    vectors = json.loads((pathlib.Path(__file__).parent / 'share-vectors.json').read_text())

    def accepts(self, mounts):
        try:
            agent.validate_mounts(mounts)
            return True
        except ValueError:
            return False

    def test_single_share_vectors(self):
        for case in self.vectors['shares']:
            with self.subTest(case['note'], tag=case['tag'], guestPath=case['guestPath']):
                mount = dict(tag=case['tag'], guestPath=case['guestPath'], readOnly=False)
                self.assertEqual(self.accepts([mount]), case['valid'])

    def test_overlap_vectors(self):
        for case in self.vectors['overlaps']:
            with self.subTest(case['note']):
                mounts = [dict(tag='t%d' % index, guestPath=path, readOnly=False) for index, path in enumerate(case['guestPaths'])]
                self.assertEqual(self.accepts(mounts), case['valid'])

    def test_swift_runner_uses_the_same_tag_rule(self):
        swift = (pathlib.Path(__file__).resolve().parents[1] / 'mac' / 'RunnerConfiguration.swift').read_text()
        self.assertIn('^[A-Za-z0-9_-]{1,%d}$' % self.vectors['maxTagLength'], swift)
        self.assertEqual(agent.MAX_TAG_LENGTH, self.vectors['maxTagLength'])


if __name__ == '__main__':
    unittest.main()
