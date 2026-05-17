export interface ProviderCredentials { apiKey?: string; baseURL?: string; workspaceId?: string; configured?: boolean }
type CredentialResolver = (provider: string) => ProviderCredentials | undefined;
let resolver: CredentialResolver | undefined;

/** Host-owned, memory-only credential boundary. Never attach secrets to AgentConfig/history. */
export function setProviderCredentialResolver(value: CredentialResolver | undefined): void {
  resolver = value;
}
export function resolveProviderCredentials(provider: string): ProviderCredentials | undefined {
  return resolver?.(provider);
}
