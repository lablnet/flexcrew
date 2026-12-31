/** Where FlexCrew's source lives. Every page takes the address from here. */
export const repoUrl = 'https://github.com/lablnet/flexcrew';

/** Building from source: the only way to run FlexCrew until installers are published. */
export const buildSteps = [
  `git clone ${repoUrl}.git`,
  'cd flexcrew',
  'pnpm install',
  'pnpm build',
];

/** What to run after the build. */
export const runCommands = [
  { label: 'Desktop app', command: 'pnpm dev:desktop' },
  { label: 'Terminal CLI', command: 'pnpm start' },
];
