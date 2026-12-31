/** Where FlexCrew's source lives. Every page takes the address from here. */
export const repoUrl = 'https://github.com/lablnet/flexcrew';

/** Building the desktop app from source: the only way to run FlexCrew until installers are published. */
export const buildSteps = [
  `git clone ${repoUrl}.git`,
  'cd flexcrew',
  'pnpm install',
  'pnpm build',
  'pnpm dev:desktop',
];
