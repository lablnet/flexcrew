import * as path from 'node:path';
import type { PortableRuntime } from './PortableRuntimeStore.js';
import type { VmConfig } from '../../types/hypermachine.js';

/** Fixed argv construction; user-controlled values never become host shell syntax or QEMU options. */
export function linuxQemuArguments(config: VmConfig, runtime: PortableRuntime): string[] {
  const arm = runtime.manifest.arch === 'arm64';
  const args = ['-machine', arm ? 'virt' : 'q35', '-accel', 'kvm', '-cpu', 'host', '-smp', String(config.cpuCount), '-m', String(config.memoryMb),
    '-nodefaults', '-no-user-config', '-no-reboot', '-display', 'none', '-monitor', 'none', '-serial', 'file:/dev/stderr',
    '-kernel', path.join(runtime.directory, 'kernel'), '-initrd', path.join(runtime.directory, 'initrd.gz'),
    '-append', `console=${arm ? "ttyAMA0" : "ttyS0"} rdinit=/init panic=-1 quiet flexcrew.transport=serial flexcrew.shares=9p flexcrew.network=${config.network ? 'nat' : 'off'}`,
    '-chardev', 'stdio,id=control,signal=off', '-device', 'virtio-serial-pci', '-device', 'virtserialport,chardev=control,name=org.flexcrew.control'];
  config.sharedDirectories.forEach((share, index) => {
    args.push('-fsdev', `local,id=share${index},path=${share.hostPath},security_model=none${share.readOnly ? ',readonly=on' : ''}`,
      '-device', `virtio-9p-pci,fsdev=share${index},mount_tag=${share.tag}`);
  });
  if (config.network) args.push('-netdev', 'user,id=internet,ipv6=off', '-device', 'virtio-net-pci,netdev=internet');
  else args.push('-nic', 'none');
  return args;
}

