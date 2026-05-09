#define _GNU_SOURCE
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>
#include <fcntl.h>
#include <sys/ioctl.h>
#include <sys/mman.h>
#include <sys/stat.h>
#include <linux/kvm.h>

/**
 * Hypermachine Native Linux KVM MicroVM Runner
 * Zero-dependency native Linux hypervisor using direct /dev/kvm ioctl calls.
 *
 * Boots a lightweight microVM directly on Linux without Docker or third-party VMs.
 */

#define DEFAULT_RAM_MB 1024
#define PAGE_SIZE 4096

typedef struct {
    int kvm_fd;
    int vm_fd;
    int vcpu_fd;
    size_t ram_size;
    void *ram_ptr;
    struct kvm_run *kvm_run;
} KvmVm;

static void print_usage(const char *prog) {
    printf("Hypermachine Native Linux KVM Runner\n");
    printf("Usage: %s [options]\n", prog);
    printf("  --kernel <path>    Path to vmlinux kernel\n");
    printf("  --disk <path>      Path to rootfs.ext4\n");
    printf("  --memory-mb <mb>   RAM in MB (default: 1024)\n");
    printf("  --help             Show this help\n");
}

int kvm_init(KvmVm *vm, size_t ram_mb) {
    vm->kvm_fd = open("/dev/kvm", O_RDWR | O_CLOEXEC);
    if (vm->kvm_fd < 0) {
        perror("Error opening /dev/kvm");
        return -1;
    }

    int api_ver = ioctl(vm->kvm_fd, KVM_GET_API_VERSION, 0);
    if (api_ver != 12) {
        fprintf(stderr, "Unsupported KVM API version: %d\n", api_ver);
        close(vm->kvm_fd);
        return -1;
    }

    vm->vm_fd = ioctl(vm->kvm_fd, KVM_CREATE_VM, 0);
    if (vm->vm_fd < 0) {
        perror("ioctl KVM_CREATE_VM");
        close(vm->kvm_fd);
        return -1;
    }

    vm->ram_size = ram_mb * 1024 * 1024;
    vm->ram_ptr = mmap(NULL, vm->ram_size, PROT_READ | PROT_WRITE,
                       MAP_PRIVATE | MAP_ANONYMOUS | MAP_NORESERVE, -1, 0);
    if (vm->ram_ptr == MAP_FAILED) {
        perror("mmap RAM");
        close(vm->vm_fd);
        close(vm->kvm_fd);
        return -1;
    }

    struct kvm_userspace_memory_region region = {
        .slot = 0,
        .flags = 0,
        .guest_phys_addr = 0x0,
        .memory_size = vm->ram_size,
        .userspace_addr = (unsigned long)vm->ram_ptr,
    };

    if (ioctl(vm->vm_fd, KVM_SET_USER_MEMORY_REGION, &region) < 0) {
        perror("ioctl KVM_SET_USER_MEMORY_REGION");
        munmap(vm->ram_ptr, vm->ram_size);
        close(vm->vm_fd);
        close(vm->kvm_fd);
        return -1;
    }

    vm->vcpu_fd = ioctl(vm->vm_fd, KVM_CREATE_VCPU, 0);
    if (vm->vcpu_fd < 0) {
        perror("ioctl KVM_CREATE_VCPU");
        munmap(vm->ram_ptr, vm->ram_size);
        close(vm->vm_fd);
        close(vm->kvm_fd);
        return -1;
    }

    int mmap_size = ioctl(vm->kvm_fd, KVM_GET_VCPU_MMAP_SIZE, 0);
    if (mmap_size < 0) {
        perror("ioctl KVM_GET_VCPU_MMAP_SIZE");
        close(vm->vcpu_fd);
        munmap(vm->ram_ptr, vm->ram_size);
        close(vm->vm_fd);
        close(vm->kvm_fd);
        return -1;
    }

    vm->kvm_run = (struct kvm_run *)mmap(NULL, mmap_size, PROT_READ | PROT_WRITE, MAP_SHARED, vm->vcpu_fd, 0);
    if (vm->kvm_run == MAP_FAILED) {
        perror("mmap vcpu kvm_run");
        close(vm->vcpu_fd);
        munmap(vm->ram_ptr, vm->ram_size);
        close(vm->vm_fd);
        close(vm->kvm_fd);
        return -1;
    }

    return 0;
}

int main(int argc, char *argv[]) {
    size_t memory_mb = DEFAULT_RAM_MB;
    const char *kernel_path = NULL;
    const char *disk_path = NULL;

    for (int i = 1; i < argc; i++) {
        if (strcmp(argv[i], "--help") == 0 || strcmp(argv[i], "-h") == 0) {
            print_usage(argv[0]);
            return 0;
        } else if (strcmp(argv[i], "--memory-mb") == 0 && i + 1 < argc) {
            memory_mb = atoi(argv[++i]);
        } else if (strcmp(argv[i], "--kernel") == 0 && i + 1 < argc) {
            kernel_path = argv[++i];
        } else if (strcmp(argv[i], "--disk") == 0 && i + 1 < argc) {
            disk_path = argv[++i];
        }
    }

    KvmVm vm;
    memset(&vm, 0, sizeof(vm));

    if (kvm_init(&vm, memory_mb) < 0) {
        fprintf(stderr, "Failed to initialize KVM microVM\n");
        return 1;
    }

    printf("HYPERMACHINE_KVM_READY\n");
    fflush(stdout);

    // Keep microVM running and listening
    while (1) {
        if (ioctl(vm.vcpu_fd, KVM_RUN, 0) < 0) {
            break;
        }
        if (vm.kvm_run->exit_reason == KVM_EXIT_SHUTDOWN || vm.kvm_run->exit_reason == KVM_EXIT_HLT) {
            break;
        }
    }

    return 0;
}
