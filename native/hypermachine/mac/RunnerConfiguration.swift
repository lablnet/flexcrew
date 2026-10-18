import Foundation
import Darwin

struct Share: Decodable {
    let tag: String
    let hostPath: String
    let guestPath: String
    let readOnly: Bool
}

struct RunnerConfiguration: Decodable {
    let network: Bool?
    let cpuCount: Int
    let memoryMb: UInt64
    let kernelPath: String
    let initrdPath: String
    let socketPath: String
    let vsockPort: UInt32
    let sharedDirectories: [Share]

    func validate() throws {
        try RuntimeImageVerifier.verify(kernel: kernelPath, initrd: initrdPath)
        guard (1...8).contains(cpuCount), (512...16384).contains(memoryMb), vsockPort == 52,
              socketPath.utf8.count < 104, sharedDirectories.count <= 16 else {
            throw RunnerError.invalid("Invalid VM resource or socket configuration.")
        }
        for file in [kernelPath, initrdPath] {
            guard file.hasPrefix("/"), FileManager.default.isReadableFile(atPath: file) else {
                throw RunnerError.invalid("Missing kernel or initial RAM disk: \(file)")
            }
        }
        var tags = Set<String>()
        var guestPaths = [String]()
        let forbiddenGuestRoots = ["/proc", "/sys", "/dev", "/run", "/etc", "/usr", "/bin", "/sbin", "/lib", "/opt"]
        let reservedGuestPaths = Set(["/", "/tmp", "/mnt", "/mnt/flexcrew"])
        let home = try canonicalHostPath(NSHomeDirectory())
        for share in sharedDirectories {
            // Foundation rewrites /private/var to /var; use the same POSIX identity as Node realpath.
            let canonical = try canonicalHostPath(share.hostPath)
            var isDir: ObjCBool = false
            let existsDir = FileManager.default.fileExists(atPath: canonical, isDirectory: &isDir) && isDir.boolValue
            let invalidHostChar = share.hostPath.contains { $0 == "," || $0 == "\r" || $0 == "\n" || $0 == "\0" }
            let invalidGuestChar = share.guestPath.contains { $0 == "\0" || $0 == "\r" || $0 == "\n" || $0 == "\\" }
            let gp = share.guestPath
            let normalizedGuest = URL(fileURLWithPath: gp).standardized.path
            let hitsForbidden = forbiddenGuestRoots.contains { gp == $0 || gp.hasPrefix($0 + "/") }
            let overlaps = guestPaths.contains { gp == $0 || gp.hasPrefix($0 + "/") || $0.hasPrefix(gp + "/") }
            guard !invalidHostChar, canonical == share.hostPath, canonical != "/", canonical != home,
                  !home.hasPrefix(canonical + "/"), URL(fileURLWithPath: canonical).deletingLastPathComponent().path != "/Users",
                  share.tag.range(of: "^[A-Za-z0-9_-]{1,31}$", options: .regularExpression) != nil,
                  tags.insert(share.tag).inserted,
                  existsDir,
                  gp.hasPrefix("/"), !gp.hasPrefix("//"), !invalidGuestChar,
                  normalizedGuest == gp, !reservedGuestPaths.contains(gp),
                  !hitsForbidden, !overlaps else {
                throw RunnerError.invalid("Invalid or overly broad workspace share.")
            }
            guestPaths.append(gp)
        }
    }

    private func canonicalHostPath(_ value: String) throws -> String {
        guard let bytes = Darwin.realpath(value, nil) else { throw RunnerError.invalid("Shared directory does not exist.") }
        defer { free(bytes) }
        return String(cString: bytes)
    }
}

enum RunnerError: Error, CustomStringConvertible {
    case invalid(String)
    var description: String { switch self { case .invalid(let message): return message } }
}
