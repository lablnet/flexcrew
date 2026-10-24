import Foundation
import Virtualization
import Darwin

/** Private Unix listener forwarding bytes to a guest-only VirtIO socket. No host shell exists here. */
final class SocketRelay {
    private let device: VZVirtioSocketDevice
    private let path: String
    private let port: UInt32
    private var listener: Int32 = -1
    private let slots = DispatchSemaphore(value: 8)

    init(device: VZVirtioSocketDevice, path: String, port: UInt32) {
        self.device = device
        self.path = path
        self.port = port
    }

    func start() throws {
        // The host creates a fresh mode-0700 parent directory; never unlink someone else's socket.
        guard !FileManager.default.fileExists(atPath: path) else { throw RunnerError.invalid("Relay socket already exists.") }
        listener = Darwin.socket(AF_UNIX, SOCK_STREAM, 0)
        guard listener >= 0 else { throw RunnerError.invalid("Cannot create relay socket.") }
        var address = sockaddr_un()
        address.sun_family = sa_family_t(AF_UNIX)
        address.sun_len = UInt8(MemoryLayout<sockaddr_un>.size)
        let bytes = Array(path.utf8CString)
        guard bytes.count <= MemoryLayout.size(ofValue: address.sun_path) else { throw RunnerError.invalid("Relay path is too long.") }
        withUnsafeMutablePointer(to: &address.sun_path) { pointer in
            pointer.withMemoryRebound(to: CChar.self, capacity: bytes.count) { destination in
                _ = bytes.withUnsafeBufferPointer { source in memcpy(destination, source.baseAddress!, bytes.count) }
            }
        }
        let bound = withUnsafePointer(to: &address) { pointer in
            pointer.withMemoryRebound(to: sockaddr.self, capacity: 1) { Darwin.bind(listener, $0, socklen_t(MemoryLayout<sockaddr_un>.size)) }
        }
        guard bound == 0, chmod(path, 0o600) == 0, Darwin.listen(listener, 8) == 0 else {
            let errText = String(cString: strerror(errno))
            Darwin.close(listener)
            unlink(path)
            throw RunnerError.invalid("Cannot bind private relay socket: \(errText)")
        }
        let fd = listener
        DispatchQueue.global(qos: .userInitiated).async { [self] in
            while true {
                let client = Darwin.accept(fd, nil, nil)
                if client < 0 { break }
                guard slots.wait(timeout: .now()) == .success else { Darwin.close(client); continue }
                var suppress: Int32 = 1
                setsockopt(client, SOL_SOCKET, SO_NOSIGPIPE, &suppress, socklen_t(MemoryLayout<Int32>.size))
                // VZ devices belong to the VM's main queue.
                DispatchQueue.main.async { [self] in
                    var completed = false
                    let deadline = DispatchWorkItem {
                        if !completed { completed = true; Darwin.close(client); self.slots.signal() }
                    }
                    DispatchQueue.main.asyncAfter(deadline: .now() + 4, execute: deadline)
                    device.connect(toPort: port) { result in
                        if completed {
                            if case .success(let connection) = result { connection.close() }
                            return
                        }
                        completed = true
                        deadline.cancel()
                        switch result {
                        case .success(let connection):
                            let session = RelaySession(client: client, guest: connection, release: { self.slots.signal() })
                            session.start()
                        case .failure:
                            Darwin.close(client)
                            self.slots.signal()
                        }
                    }
                }
            }
        }
    }

    func stop() {
        if listener >= 0 { Darwin.shutdown(listener, SHUT_RDWR); Darwin.close(listener); listener = -1 }
        unlink(path)
    }
}

/** EOF/cancellation closes both directions; the guest kills the associated process group. */
private final class RelaySession {
    private let client: Int32
    private let guest: VZVirtioSocketConnection
    private let release: () -> Void
    private let group = DispatchGroup()

    init(client: Int32, guest: VZVirtioSocketConnection, release: @escaping () -> Void) {
        self.client = client; self.guest = guest; self.release = release
    }

    func start() {
        var suppress: Int32 = 1
        var timeout = timeval(tv_sec: 3610, tv_usec: 0)
        for fd in [client, guest.fileDescriptor] {
            setsockopt(fd, SOL_SOCKET, SO_NOSIGPIPE, &suppress, socklen_t(MemoryLayout<Int32>.size))
            setsockopt(fd, SOL_SOCKET, SO_RCVTIMEO, &timeout, socklen_t(MemoryLayout<timeval>.size))
            setsockopt(fd, SOL_SOCKET, SO_SNDTIMEO, &timeout, socklen_t(MemoryLayout<timeval>.size))
        }
        for (source, destination, limit) in [(client, guest.fileDescriptor, 1_052_672), (guest.fileDescriptor, client, 20 * 1024 * 1024)] {
            group.enter()
            DispatchQueue.global(qos: .userInitiated).async { [self] in
                pump(source: source, destination: destination, limit: limit)
                // Shutdown wakes the opposite pump before either descriptor is released.
                Darwin.shutdown(client, SHUT_RDWR)
                Darwin.shutdown(guest.fileDescriptor, SHUT_RDWR)
                group.leave()
            }
        }
        group.notify(queue: .global()) { [self] in
            Darwin.close(client); guest.close(); release()
        }
    }

    private func pump(source: Int32, destination: Int32, limit: Int) {
        var bytes = [UInt8](repeating: 0, count: 16384)
        var total = 0
        while true {
            let count = Darwin.read(source, &bytes, bytes.count)
            if count < 0 && errno == EINTR { continue }
            if count <= 0 { return }
            total += count
            if total > limit { return }
            let sent = bytes.withUnsafeBytes { buffer -> Bool in
                var offset = 0
                while offset < count {
                    let written = Darwin.write(destination, buffer.baseAddress!.advanced(by: offset), count - offset)
                    if written < 0 && errno == EINTR { continue }
                    if written <= 0 { return false }
                    offset += written
                }
                return true
            }
            if !sent { return }
        }
    }
}
