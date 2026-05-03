/** Read FlexCrew settings while accepting pre-rename environment files. */
export function getFlexCrewEnv(key: string): string | undefined {
  return process.env[`FLEXCREW_${key}`] ?? process.env[`AGENTBUILD_${key}`];
}
