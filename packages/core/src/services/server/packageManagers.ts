/**
 * The package managers the Server agent knows and the one command line per manager and action. Every
 * changing command runs without questions (`-y`, `--noconfirm`, `--non-interactive`), because nobody
 * can answer a prompt over a non-interactive ssh. Names reach here already checked by `packageName`
 * and are quoted again with `shellQuote`.
 */
import { shellQuote } from '../../utils/shellQuote.js';

export const PACKAGE_MANAGERS = ['apt-get', 'dnf', 'yum', 'apk', 'pacman', 'zypper'] as const;
export type PackageManager = (typeof PACKAGE_MANAGERS)[number];

export const PACKAGE_ACTIONS = ['search', 'installed', 'updates', 'install', 'remove', 'upgrade'] as const;
export type PackageAction = (typeof PACKAGE_ACTIONS)[number];

/** Actions that change the machine and so ask through `server_change`. */
export const CHANGING_PACKAGE_ACTIONS: ReadonlySet<PackageAction> = new Set(['install', 'remove', 'upgrade']);

/** Prints the first package manager found on the machine, or exits 1 when there is none. */
export const DETECT_PACKAGE_MANAGER_LINE =
  `for m in ${PACKAGE_MANAGERS.join(' ')}; do command -v "$m" >/dev/null 2>&1 && { echo "$m"; exit 0; }; done; exit 1`;

/** The manager named in `detect` output, or null for anything else. */
export function parsePackageManager(output: string): PackageManager | null {
  const name = output.trim().split('\n')[0]?.trim();
  return (PACKAGE_MANAGERS as readonly string[]).includes(name ?? '') ? (name as PackageManager) : null;
}

const words = (names: readonly string[]) => names.map(shellQuote).join(' ');
const filter = (term: string | undefined) => (term ? ` | grep -i -F -e ${shellQuote(term)}` : '');
const RPM_INSTALLED = `rpm -qa --qf '%{NAME} %{VERSION}-%{RELEASE}\\n' | sort`;

/**
 * The command line for one action. `names` is the package list for install, remove and upgrade (an
 * empty list upgrades everything), and `term` the search term or the filter for `installed`.
 * Returns null when the manager has no safe form of the action (pacman never upgrades single packages).
 */
export function packageCommand(manager: PackageManager, action: PackageAction, names: readonly string[] = [], term?: string): string | null {
  const list = words(names);
  switch (manager) {
    case 'apt-get':
      switch (action) {
        case 'search': return `apt-cache search --names-only ${shellQuote(term ?? '')} | head -n 50`;
        case 'installed': return `dpkg-query -W -f='\${Package} \${Version}\\n'${filter(term)} | head -n 300`;
        case 'updates': return 'apt list --upgradable 2>/dev/null | tail -n +2 | head -n 300';
        case 'install': return `apt-get update -q && DEBIAN_FRONTEND=noninteractive apt-get install -y -q ${list}`;
        case 'remove': return `DEBIAN_FRONTEND=noninteractive apt-get remove -y -q ${list}`;
        case 'upgrade': return names.length
          ? `apt-get update -q && DEBIAN_FRONTEND=noninteractive apt-get install -y -q --only-upgrade ${list}`
          : 'apt-get update -q && DEBIAN_FRONTEND=noninteractive apt-get upgrade -y -q';
      }
      break;
    case 'dnf':
    case 'yum':
      switch (action) {
        case 'search': return `${manager} search -q ${shellQuote(term ?? '')} | head -n 50`;
        case 'installed': return `${RPM_INSTALLED}${filter(term)} | head -n 300`;
        // check-update exits 100 when updates exist; that is an answer, not a failure.
        case 'updates': return `${manager} check-update -q; c=$?; [ "$c" = 100 ] && exit 0; exit $c`;
        case 'install': return `${manager} install -y -q ${list}`;
        case 'remove': return `${manager} remove -y -q ${list}`;
        case 'upgrade': return `${manager} upgrade -y -q${names.length ? ` ${list}` : ''}`;
      }
      break;
    case 'apk':
      switch (action) {
        case 'search': return `apk search ${shellQuote(term ?? '')} | head -n 50`;
        case 'installed': return `apk info -v 2>/dev/null${filter(term)} | head -n 300`;
        case 'updates': return `apk version -l '<' 2>/dev/null | head -n 300`;
        case 'install': return `apk add ${list}`;
        case 'remove': return `apk del ${list}`;
        case 'upgrade': return `apk update && apk upgrade${names.length ? ` ${list}` : ''}`;
      }
      break;
    case 'pacman':
      switch (action) {
        case 'search': return `pacman -Ss ${shellQuote(term ?? '')} | head -n 100`;
        case 'installed': return `pacman -Q${filter(term)} | head -n 300`;
        case 'updates': return 'pacman -Qu | head -n 300';
        case 'install': return `pacman -S --noconfirm --needed ${list}`;
        case 'remove': return `pacman -R --noconfirm ${list}`;
        // Arch does not support upgrading single packages (partial upgrades break the system).
        case 'upgrade': return names.length ? null : 'pacman -Syu --noconfirm';
      }
      break;
    case 'zypper':
      switch (action) {
        case 'search': return `zypper --non-interactive search ${shellQuote(term ?? '')} | head -n 60`;
        case 'installed': return `${RPM_INSTALLED}${filter(term)} | head -n 300`;
        case 'updates': return 'zypper --non-interactive list-updates | head -n 300';
        case 'install': return `zypper --non-interactive install ${list}`;
        case 'remove': return `zypper --non-interactive remove ${list}`;
        case 'upgrade': return `zypper --non-interactive update${names.length ? ` ${list}` : ''}`;
      }
      break;
  }
  return null;
}
