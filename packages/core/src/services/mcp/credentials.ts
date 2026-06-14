let resolver: ((id: string, projectRoot?: string) => string | undefined) | undefined;
export const credentialPrefix = 'flexcrew-secret:';
export function setMcpCredentialResolver(value: typeof resolver): void {
  resolver = value;
}
export function resolveMcpValues(
  values: Record<string, string> = {},
  projectRoot?: string
): Record<string, string> {
  return Object.fromEntries(
    Object.entries(values).map(([name, value]) => {
      if (!value.startsWith(credentialPrefix)) return [name, value];
      const secret = resolver?.(value.slice(credentialPrefix.length), projectRoot);
      if (!secret) throw new Error('Unlock saved MCP credentials in FlexCrew settings.');
      return [name, secret];
    })
  );
}
