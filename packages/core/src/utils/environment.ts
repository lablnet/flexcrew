/**
 * Copy only the named variables from an environment. Child processes started for the agent get an
 * allowlisted environment built with this, never `process.env`, so API keys and tokens stay out.
 */
export function pickEnvironment(source: NodeJS.ProcessEnv, keys: readonly string[]): NodeJS.ProcessEnv {
  const environment: NodeJS.ProcessEnv = {};
  for (const key of keys) if (source[key] !== undefined) environment[key] = source[key];
  return environment;
}
