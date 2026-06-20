import Foundation
import Virtualization
import Darwin

/** macOS ARM64 launcher. Guest readiness is verified by the host protocol, never a boot banner. */
@main
struct RunnerMain {
    static var runner: NativeRunner?
    static func main() {
        if CommandLine.arguments.contains("--help") {
            print("FlexCrew native VM: vz-runner --config <private-json-file> | --capabilities")
            return
        }
        if CommandLine.arguments.contains("--capabilities") {
            print("{\"protocolVersion\":1,\"launchProtocol\":\"json-v1\",\"commandTransport\":true,\"sharedDirectories\":true,\"network\":false,\"networkModes\":[\"off\",\"nat\"],\"architecture\":\"arm64\"}")
            return
        }
        do {
            if CommandLine.arguments.contains("--check-console") {
                let console = NativeConsole()
                _ = console.makeDevice()
                print("Native serial console verified")
                return
            }
            if CommandLine.arguments.count == 4 && CommandLine.arguments[1] == "--verify-images" {
                try RuntimeImageVerifier.verify(kernel: CommandLine.arguments[2], initrd: CommandLine.arguments[3])
                print("Guest image identity verified")
                return
            }
            guard CommandLine.arguments.count == 3, CommandLine.arguments[1] == "--config" else { throw RunnerError.invalid("Expected --config <file>.") }
            let data = try Data(contentsOf: URL(fileURLWithPath: CommandLine.arguments[2]))
            guard data.count <= 65536 else { throw RunnerError.invalid("Configuration exceeds 64 KiB.") }
            let configuration = try JSONDecoder().decode(RunnerConfiguration.self, from: data)
            try configuration.validate()
            let native = NativeRunner()
            runner = native
            try native.start(configuration)
            RunLoop.main.run()
        } catch {
            fputs("Native VM error: \(error)\n", stderr)
            exit(1)
        }
    }
}

final class NativeRunner: NSObject, VZVirtualMachineDelegate {
    private var vm: VZVirtualMachine?
    private var relay: SocketRelay?
    private var signals: [DispatchSourceSignal] = []
    private var parentMonitor: DispatchSourceTimer?
    private var console: NativeConsole?

    func start(_ settings: RunnerConfiguration) throws {
        guard VZVirtualMachine.isSupported else { throw RunnerError.invalid("Virtualization is unavailable on this Mac.") }
        let configuration = VZVirtualMachineConfiguration()
        configuration.cpuCount = settings.cpuCount
        configuration.memorySize = settings.memoryMb * 1024 * 1024
        let loader = VZLinuxBootLoader(kernelURL: URL(fileURLWithPath: settings.kernelPath))
        loader.initialRamdiskURL = URL(fileURLWithPath: settings.initrdPath)
        loader.commandLine = "console=hvc0 rdinit=/init panic=-1 quiet flexcrew.network=\(settings.network == true ? "nat" : "off")"
        configuration.bootLoader = loader
        configuration.entropyDevices = [VZVirtioEntropyDeviceConfiguration()]
        configuration.socketDevices = [VZVirtioSocketDeviceConfiguration()]
        if settings.network == true {
            let network = VZVirtioNetworkDeviceConfiguration()
            network.macAddress = VZMACAddress.randomLocallyAdministered()
            network.attachment = VZNATNetworkDeviceAttachment()
            configuration.networkDevices = [network]
        } else {
            configuration.networkDevices = []
        }
        configuration.directorySharingDevices = settings.sharedDirectories.map { share in
            let device = VZVirtioFileSystemDeviceConfiguration(tag: share.tag)
            device.share = VZSingleDirectoryShare(directory: VZSharedDirectory(url: URL(fileURLWithPath: share.hostPath), readOnly: share.readOnly))
            return device
        }
        let serialConsole = NativeConsole()
        console = serialConsole
        configuration.serialPorts = [serialConsole.makeDevice()]
        try configuration.validate()
        let machine = VZVirtualMachine(configuration: configuration)
        machine.delegate = self
        vm = machine
        let parent = getppid()
        let monitor = DispatchSource.makeTimerSource(queue: .main)
        monitor.schedule(deadline: .now() + 1, repeating: 1)
        monitor.setEventHandler { [weak self] in if getppid() != parent { self?.shutdown() } }
        monitor.resume()
        parentMonitor = monitor
        for number in [SIGTERM, SIGINT] {
            signal(number, SIG_IGN)
            let source = DispatchSource.makeSignalSource(signal: number, queue: .main)
            source.setEventHandler { [weak self] in self?.shutdown() }
            source.resume()
            signals.append(source)
        }
        machine.start { [self] result in
            do {
                try result.get()
                guard let device = machine.socketDevices.first as? VZVirtioSocketDevice else { throw RunnerError.invalid("Guest vsock device is unavailable.") }
                let server = SocketRelay(device: device, path: settings.socketPath, port: settings.vsockPort)
                try server.start()
                relay = server
                // This only announces the local listener. The host still performs bootstrap + health.
                print("FLEXCREW_RELAY_LISTENING")
                fflush(stdout)
            } catch {
                fputs("VM start failed: \(error)\n", stderr)
                shutdown(code: 1)
            }
        }
    }

    func shutdown(code: Int32 = 0) {
        relay?.stop()
        guard let vm = vm, vm.canStop else { exit(code) }
        vm.stop { _ in exit(code) }
        DispatchQueue.main.asyncAfter(deadline: .now() + 3) { exit(code) }
    }

    func guestDidStop(_ virtualMachine: VZVirtualMachine) { shutdown() }
    func virtualMachine(_ virtualMachine: VZVirtualMachine, didStopWithError error: Error) {
        fputs("Guest stopped: \(error)\n", stderr)
        shutdown(code: 1)
    }
}

/** VZ requires pollable descriptors. Retain both ends; /dev/null is not valid serial input. */
final class NativeConsole {
    private let input = Pipe()
    private let output = Pipe()

    init() {
        output.fileHandleForReading.readabilityHandler = { handle in
            let bytes = handle.availableData
            if bytes.isEmpty { handle.readabilityHandler = nil }
            else { FileHandle.standardError.write(bytes) }
        }
    }

    func makeDevice() -> VZVirtioConsoleDeviceSerialPortConfiguration {
        let device = VZVirtioConsoleDeviceSerialPortConfiguration()
        device.attachment = VZFileHandleSerialPortAttachment(
            fileHandleForReading: input.fileHandleForReading,
            fileHandleForWriting: output.fileHandleForWriting
        )
        return device
    }

    deinit { output.fileHandleForReading.readabilityHandler = nil }
}
