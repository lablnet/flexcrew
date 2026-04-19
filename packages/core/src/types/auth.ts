export interface AuthStatus {
  model: string;
  provider: string;
  keys: Record<string, boolean>;
}