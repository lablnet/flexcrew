import Foundation
import CryptoKit

/** Guest hashes are compiled into the signed runner, binding the Linux image to its publisher. */
enum RuntimeImageVerifier {
    static func verify(kernel: String, initrd: String) throws {
        for (filename, expected) in [(kernel, GuestImageIdentity.kernel), (initrd, GuestImageIdentity.initrd)] {
            let stream = try FileHandle(forReadingFrom: URL(fileURLWithPath: filename))
            defer { try? stream.close() }
            var digest = SHA256()
            while let data = try stream.read(upToCount: 1024 * 1024), !data.isEmpty { digest.update(data: data) }
            let actual = digest.finalize().map { String(format: "%02x", $0) }.joined()
            guard actual == expected else { throw RunnerError.invalid("Guest image does not match this signed runtime: \(filename)") }
        }
    }
}
