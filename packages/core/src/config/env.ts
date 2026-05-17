let settingsResolver: ((key: string) => string | undefined) | undefined;
/** Desktop replaces environment configuration with its saved settings without mutating process.env. */
export function setFlexCrewSettingsResolver(resolver: typeof settingsResolver): void { settingsResolver = resolver; }
export function getHostSetting(key: string, legacyName: string): string | undefined {
  return settingsResolver ? settingsResolver(key) : process.env[legacyName] ?? getFlexCrewEnv(key);
}
/** CLI accepts legacy environment files; desktop uses a host-owned settings resolver. */
export function getFlexCrewEnv(key: string): string | undefined {
  if (settingsResolver && key !== 'HOME') return settingsResolver(key);
  return process.env[`FLEXCREW_${key}`] ?? process.env[`AGENTBUILD_${key}`];
}
