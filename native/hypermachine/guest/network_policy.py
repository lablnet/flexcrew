"""Keep command sockets away from hypervisor/host control transports, across exec/fork."""
import ctypes
import errno
import platform

# Classic BPF over struct seccomp_data: arch, syscall number, then the socket domain.
LD_W_ABS, JMP_JEQ_K, JMP_JGE_K, RET_K = 0x20, 0x15, 0x35, 0x06
ALLOW, ERRNO, KILL = 0x7fff0000, 0x00050000, 0x80000000


def socket_filter(machine):
    if machine in ('x86_64', 'AMD64'):
        architecture, socket_number, pair_number = 0xc000003e, 41, 53
    elif machine in ('aarch64', 'arm64'):
        architecture, socket_number, pair_number = 0xc00000b7, 198, 199
    else:
        raise ValueError('Unsupported guest architecture for socket isolation.')
    return [
        (LD_W_ABS, 0, 0, 4),
        (JMP_JEQ_K, 1, 0, architecture),
        (RET_K, 0, 0, KILL),
        (LD_W_ABS, 0, 0, 0),
        # Disallow x32/alternate syscall tables bypassing the socket policy.
        (JMP_JGE_K, 0, 1, 0x40000000),
        (RET_K, 0, 0, ERRNO | errno.EPERM),
        # io_uring can create sockets without going through the socket syscall filter.
        (JMP_JEQ_K, 0, 1, 425),  # io_uring_setup on both supported guest architectures
        (RET_K, 0, 0, ERRNO | errno.EPERM),
        (JMP_JEQ_K, 2, 0, socket_number),
        (JMP_JEQ_K, 1, 0, pair_number),
        (RET_K, 0, 0, ALLOW),
        (LD_W_ABS, 0, 0, 16),
        # Unix, IPv4, IPv6 and netlink only. In particular, no AF_VSOCK host channel.
        (JMP_JEQ_K, 4, 0, 1),
        (JMP_JEQ_K, 3, 0, 2),
        (JMP_JEQ_K, 2, 0, 10),
        (JMP_JEQ_K, 1, 0, 16),
        (RET_K, 0, 0, ERRNO | errno.EAFNOSUPPORT),
        (RET_K, 0, 0, ALLOW),
    ]


def restrict_sockets():
    class Filter(ctypes.Structure):
        _fields_ = [('code', ctypes.c_ushort), ('jt', ctypes.c_ubyte), ('jf', ctypes.c_ubyte), ('k', ctypes.c_uint32)]

    class Program(ctypes.Structure):
        _fields_ = [('length', ctypes.c_ushort), ('filters', ctypes.POINTER(Filter))]

    instructions = socket_filter(platform.machine())
    filters = (Filter * len(instructions))(*(Filter(*instruction) for instruction in instructions))
    program = Program(len(instructions), filters)
    libc = ctypes.CDLL(None, use_errno=True)
    if libc.prctl(38, 1, 0, 0, 0) != 0:  # PR_SET_NO_NEW_PRIVS
        raise OSError(ctypes.get_errno(), 'Cannot enable no-new-privileges for socket isolation.')
    if libc.prctl(22, 2, ctypes.byref(program), 0, 0) != 0:  # PR_SET_SECCOMP / SECCOMP_MODE_FILTER
        raise OSError(ctypes.get_errno(), 'Cannot isolate command sockets from host control transports.')
