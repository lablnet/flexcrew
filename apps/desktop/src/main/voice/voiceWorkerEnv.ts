/**
 * Environment for the offline voice ONNX `utilityProcess`.
 *
 * Mirrors the hypervisor convention (`hypervisorEnvironment` in core): the child gets only what the
 * OS loader and ONNX runtime need, never the parent's API keys, tokens or proxy credentials. The
 * worker performs no network I/O (downloads run in the host), so no proxy variables are passed.
 */
const VOICE_WORKER_ENV_ALLOWLIST = [
  'PATH',
  'HOME',
  'USER',
  'LOGNAME',
  'LANG',
  'LC_ALL',
  'TMPDIR',
  'TEMP',
  'TMP',
  'USERPROFILE',
  'SYSTEMROOT',
  'SystemRoot',
  'WINDIR',
  'PATHEXT',
] as const;

/** Variable through which the host tells the worker where verified model files live. */
export const VOICE_MODELS_DIR_ENV = 'FLEXCREW_VOICE_MODELS_DIR';

/** Build the minimal worker environment from `source` plus the models directory. */
export function voiceWorkerEnvironment(source: NodeJS.ProcessEnv, modelsDir: string): NodeJS.ProcessEnv {
  const environment: NodeJS.ProcessEnv = {};
  for (const key of VOICE_WORKER_ENV_ALLOWLIST) {
    if (source[key] !== undefined) environment[key] = source[key];
  }
  environment[VOICE_MODELS_DIR_ENV] = modelsDir;
  return environment;
}
