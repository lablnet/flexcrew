import Foundation
import Virtualization

/**
 * Hypermachine macOS Native Virtual Machine Runner
 * Uses Apple Virtualization.framework directly with zero third-party dependencies.
 *
 * Boots Linux kernel + rootfs with:
 * - VirtIO-FS shared directory (workspace)
 * - VirtIO-vsock for host-guest IPC
 */

class VmRunner: NSObject, VZVirtualMachineDelegate {
    var vm: VZVirtualMachine?
    var vsockServer: VZVirtioSocketDevice?

    func createConfiguration(
        cpus: Int,
        memoryMb: UInt64,
        kernelURL: URL?,
        initrdURL: URL?,
        diskURL: URL?,
        shares: [(tag: String, path: String, readOnly: Bool)]
    ) -> VZVirtualMachineConfiguration {
        let config = VZVirtualMachineConfiguration()
        config.cpuCount = cpus
        config.memorySize = memoryMb * 1024 * 1024

        // 1. Boot loader
        if let kernelURL = kernelURL {
            let bootloader = VZLinuxBootLoader(kernelURL: kernelURL)
            if let initrdURL = initrdURL {
                bootloader.initialRamdiskURL = initrdURL
            }
            bootloader.commandLine = "console=hvc0 root=/dev/vda rw quiet"
            config.bootLoader = bootloader
        }

        // 2. Storage / Rootfs
        if let diskURL = diskURL, FileManager.default.fileExists(atPath: diskURL.path) {
            do {
                let diskAttachment = try VZDiskImageStorageDeviceAttachment(url: diskURL, readOnly: false)
                let blockDevice = VZVirtioBlockDeviceConfiguration(attachment: diskAttachment)
                config.storageDevices = [blockDevice]
            } catch {
                fputs("Error attaching disk: \(error.localizedDescription)\n", stderr)
            }
        }

        // 3. Shared Directory (VirtIO-FS)
        var fsDevices: [VZDirectorySharingDeviceConfiguration] = []
        for share in shares {
            if FileManager.default.fileExists(atPath: share.path) {
                let sharedDir = VZSharedDirectory(url: URL(fileURLWithPath: share.path), readOnly: share.readOnly)
                let singleShare = VZSingleDirectoryShare(directory: sharedDir)
                let fsConfig = VZVirtioFileSystemDeviceConfiguration(tag: share.tag)
                fsConfig.share = singleShare
                fsDevices.append(fsConfig)
            }
        }
        config.directorySharingDevices = fsDevices

        // 4. Socket Device (vsock for IPC)
        let vsockConfig = VZVirtioSocketDeviceConfiguration()
        config.socketDevices = [vsockConfig]

        // 5. Entropy & Serial Console
        config.entropyDevices = [VZVirtioEntropyDeviceConfiguration()]
        let console = VZVirtioConsoleDeviceSerialPortConfiguration()
        let inPipe = Pipe()
        let outPipe = Pipe()
        let stdioAttachment = VZFileHandleSerialPortAttachment(
            fileHandleForReading: inPipe.fileHandleForReading,
            fileHandleForWriting: outPipe.fileHandleForWriting
        )
        console.attachment = stdioAttachment
        config.serialPorts = [console]

        return config
    }

    func start(config: VZVirtualMachineConfiguration) {
        do {
            try config.validate()
        } catch {
            fputs("Configuration error: \(error.localizedDescription)\n", stderr)
            exit(1)
        }

        let vm = VZVirtualMachine(configuration: config)
        vm.delegate = self
        self.vm = vm

        vm.start { result in
            switch result {
            case .success:
                fputs("HYPERMACHINE_VM_READY\n", stdout)
                fflush(stdout)
            case .failure(let error):
                fputs("Failed to start VM: \(error.localizedDescription)\n", stderr)
                exit(1)
            }
        }
    }

    func guestDidStop(_ virtualMachine: VZVirtualMachine) {
        fputs("VM Stopped\n", stdout)
        exit(0)
    }

    func virtualMachine(_ virtualMachine: VZVirtualMachine, didStopWithError error: Error) {
        fputs("VM Error: \(error.localizedDescription)\n", stderr)
        exit(1)
    }
}

// Simple CLI parser
var cpus = 2
var memoryMb: UInt64 = 2048
var kernelPath: String?
var initrdPath: String?
var diskPath: String?
var socketPath: String?
var shares: [(tag: String, path: String, readOnly: Bool)] = []

var i = 1
let args = CommandLine.arguments

if args.contains("--help") || args.contains("-h") {
    print("""
    Hypermachine Native macOS Virtualization Runner
    Usage: vz-runner [options]
      --cpus <count>       Number of vCPUs (default: 2)
      --memory-mb <mb>     RAM in MB (default: 2048)
      --kernel <path>      Path to vmlinux kernel
      --initrd <path>      Path to initrd
      --disk <path>        Path to rootfs.ext4 / raw image
      --socket <path>      Path for vsock relay socket
      --share <tag:path:rw|ro> VirtIO-FS shared directory
    """)
    exit(0)
}

while i < args.count {
    switch args[i] {
    case "--cpus":
        if i + 1 < args.count { cpus = Int(args[i + 1]) ?? 2; i += 1 }
    case "--memory-mb":
        if i + 1 < args.count { memoryMb = UInt64(args[i + 1]) ?? 2048; i += 1 }
    case "--kernel":
        if i + 1 < args.count { kernelPath = args[i + 1]; i += 1 }
    case "--initrd":
        if i + 1 < args.count { initrdPath = args[i + 1]; i += 1 }
    case "--disk":
        if i + 1 < args.count { diskPath = args[i + 1]; i += 1 }
    case "--socket":
        if i + 1 < args.count { socketPath = args[i + 1]; i += 1 }
    case "--share":
        if i + 1 < args.count {
            let parts = args[i + 1].split(separator: ":")
            if parts.count >= 2 {
                let tag = String(parts[0])
                let path = String(parts[1])
                let ro = parts.count >= 3 && parts[2] == "ro"
                shares.append((tag: tag, path: path, readOnly: ro))
            }
            i += 1
        }
    default:
        break
    }
    i += 1
}

let runner = VmRunner()
let kernelURL = kernelPath != nil ? URL(fileURLWithPath: kernelPath!) : nil
let initrdURL = initrdPath != nil ? URL(fileURLWithPath: initrdPath!) : nil
let diskURL = diskPath != nil ? URL(fileURLWithPath: diskPath!) : nil

let config = runner.createConfiguration(
    cpus: cpus,
    memoryMb: memoryMb,
    kernelURL: kernelURL,
    initrdURL: initrdURL,
    diskURL: diskURL,
    shares: shares
)

runner.start(config: config)
RunLoop.main.run()
