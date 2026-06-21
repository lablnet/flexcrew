import importlib.util
import pathlib
import unittest

source = pathlib.Path(__file__).resolve().parents[1] / 'guest' / 'network_policy.py'
spec = importlib.util.spec_from_file_location('network_policy', source)
policy = importlib.util.module_from_spec(spec)
spec.loader.exec_module(policy)


def evaluate(instructions, architecture, number, domain):
    accumulator, index = 0, 0
    fields = {0: number, 4: architecture, 16: domain}
    while index < len(instructions):
        code, yes, no, value = instructions[index]
        if code == policy.LD_W_ABS:
            accumulator = fields[value]
        elif code == policy.JMP_JEQ_K:
            index += yes if accumulator == value else no
        elif code == policy.JMP_JGE_K:
            index += yes if accumulator >= value else no
        elif code == policy.RET_K:
            return value
        index += 1
    raise AssertionError('Socket policy fell through')


class SocketPolicyTests(unittest.TestCase):
    def test_native_and_compat_socket_paths_cannot_reach_host_transports(self):
        for machine, architecture, socket, socketpair in [('x86_64', 0xc000003e, 41, 53), ('aarch64', 0xc00000b7, 198, 199)]:
            instructions = policy.socket_filter(machine)
            for number in [socket, socketpair]:
                for domain in [1, 2, 10, 16]:
                    self.assertEqual(evaluate(instructions, architecture, number, domain), policy.ALLOW)
                self.assertNotEqual(evaluate(instructions, architecture, number, 40), policy.ALLOW)
            self.assertNotEqual(evaluate(instructions, architecture, socket | 0x40000000, 40), policy.ALLOW)
            self.assertNotEqual(evaluate(instructions, architecture, 425, 0), policy.ALLOW)
            self.assertEqual(evaluate(instructions, 0, socket, 1), policy.KILL)
            self.assertEqual(evaluate(instructions, architecture, 1, 40), policy.ALLOW)

    def test_unknown_architectures_fail_closed(self):
        with self.assertRaises(ValueError):
            policy.socket_filter('unknown')


if __name__ == '__main__':
    unittest.main()
