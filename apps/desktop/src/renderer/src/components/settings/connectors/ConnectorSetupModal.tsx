import { useState, useRef, useEffect } from 'react';
import { Button } from '@lablnet/ui';
import { settingsInputClass } from '../ProviderSettings.js';
import type { IntegrationSnapshot, McpSettingsInput } from '../../../../../shared/types/settings.js';
import type { ConnectorPreset, ConnectorTestResult } from '@flexcrew/core/types/connectors.js';
import { ExternalLink, CheckCircle2, AlertCircle, Loader2 } from 'lucide-react';

type Server = IntegrationSnapshot['servers'][number];

export function ConnectorSetupModal({
  preset,
  server,
  revision,
  busy,
  testing,
  testResult,
  onTest,
  onSave,
  onCancel,
  onDirty,
}: {
  preset?: ConnectorPreset | null;
  server?: Server;
  revision: string;
  busy: boolean;
  testing: boolean;
  testResult: ConnectorTestResult | null;
  onTest: (input: McpSettingsInput) => Promise<ConnectorTestResult>;
  onSave: (input: McpSettingsInput) => void;
  onCancel: () => void;
  onDirty: (dirty: boolean) => void;
}) {
  const formRef = useRef<HTMLFieldSetElement>(null);

  useEffect(() => {
    requestAnimationFrame(() => {
      formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }, [preset?.id, server?.name]);

  const [name, setName] = useState(server?.name ?? preset?.id ?? '');
  const [scope, setScope] = useState<'global' | 'local'>(server?.scope ?? 'global');
  const [transport, setTransport] = useState<'stdio' | 'http' | 'sse'>(
    server?.transport ?? preset?.transport ?? 'http'
  );
  const [command, setCommand] = useState(server?.command ?? preset?.command ?? '');
  const [args, setArgs] = useState(
    JSON.stringify(server?.args ?? preset?.defaultArgs ?? (transport === 'stdio' ? [] : []))
  );
  const [cwd, setCwd] = useState(server?.cwd ?? '');
  const [url, setUrl] = useState(server?.url ?? preset?.defaultUrl ?? '');
  const [fieldValues, setFieldValues] = useState<Record<string, string>>({});
  const [rawSecrets, setRawSecrets] = useState('');
  const [error, setError] = useState('');

  const buildPayload = (): McpSettingsInput => {
    let parsedArgs: string[] = [];
    if (transport === 'stdio') {
      try {
        parsedArgs = JSON.parse(args);
        if (!Array.isArray(parsedArgs) || parsedArgs.some(a => typeof a !== 'string')) {
          throw new Error('Arguments must be a JSON array of strings.');
        }
      } catch (e: any) {
        throw new Error(e.message || 'Invalid arguments JSON.');
      }
    }

    let secretsObj: Record<string, string> | undefined;
    if (preset && preset.fields.length > 0) {
      const activeFields: Record<string, string> = {};
      for (const [k, v] of Object.entries(fieldValues)) {
        if (v.trim()) activeFields[k] = v.trim();
      }
      if (Object.keys(activeFields).length > 0) {
        secretsObj = activeFields;
      }
    } else if (rawSecrets.trim()) {
      try {
        const parsed = JSON.parse(rawSecrets);
        if (typeof parsed !== 'object' || Array.isArray(parsed) || Object.values(parsed).some(v => typeof v !== 'string')) {
          throw new Error('Credentials must be a JSON object with string values.');
        }
        secretsObj = parsed;
      } catch (e: any) {
        throw new Error(e.message || 'Invalid credentials JSON.');
      }
    }

    return {
      name: name.trim(),
      presetId: preset?.id,
      scope,
      transport,
      command: command.trim() || undefined,
      args: parsedArgs,
      cwd: cwd.trim() || undefined,
      url: url.trim() || undefined,
      secrets: secretsObj,
      revision,
    };
  };

  const handleTest = async () => {
    setError('');
    try {
      const payload = buildPayload();
      await onTest(payload);
    } catch (e: any) {
      setError(e.message || 'Validation failed before testing.');
    }
  };

  const handleSubmit = () => {
    setError('');
    try {
      const payload = buildPayload();
      onSave(payload);
    } catch (e: any) {
      setError(e.message || 'Invalid configuration.');
    }
  };

  return (
    <fieldset
      ref={formRef}
      disabled={busy || testing}
      onChange={() => onDirty(true)}
      className="space-y-4 rounded-2xl border border-indigo-500/30 bg-surface-elevated/80 p-5 shadow-xl backdrop-blur"
    >
      <legend className="px-2 font-semibold text-white">
        {server ? `Edit ${server.name}` : preset ? `Connect ${preset.name}` : 'Add connector'}
      </legend>

      {preset && (
        <div className="rounded-xl border border-indigo-500/20 bg-indigo-500/5 p-4 text-xs space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="font-semibold text-indigo-300">Setup Walkthrough</h4>
            <span className="text-[11px] text-muted-foreground uppercase">{preset.category}</span>
          </div>
          <p className="text-muted-foreground">{preset.setupGuide.overview}</p>
          <div className="space-y-2 pt-1 border-t border-indigo-500/10">
            {preset.setupGuide.steps.map(step => (
              <div key={step.step} className="flex items-start gap-2">
                <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-indigo-500/20 text-[10px] font-bold text-indigo-300">
                  {step.step}
                </span>
                <div className="space-y-0.5">
                  <p className="font-medium text-white/90">{step.title}</p>
                  <p className="text-muted-foreground">{step.instruction}</p>
                  {step.link && (
                    <a
                      href={step.link.url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-indigo-400 hover:text-indigo-300 underline mt-0.5"
                    >
                      {step.link.label}
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {preset ? (
        <>
          {preset.fields.length > 0 ? (
            <div className="space-y-3 pt-2">
              <h4 className="text-xs font-semibold text-white/90">Credentials & Access</h4>
              {preset.fields.map(field => (
                <div key={field.key} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-muted-foreground">
                      {field.label} {field.required ? '*' : ''}
                    </span>
                    {field.externalLink && (
                      <a
                        href={field.externalLink.url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-indigo-400 hover:text-indigo-300 text-[11px]"
                      >
                        {field.externalLink.label}
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                  <input
                    type={field.type === 'secret' ? 'password' : 'text'}
                    className={settingsInputClass}
                    placeholder={field.placeholder}
                    value={fieldValues[field.key] ?? ''}
                    onChange={e =>
                      setFieldValues(prev => ({ ...prev, [field.key]: e.target.value }))
                    }
                  />
                  <p className="text-[11px] text-muted-foreground">{field.helpText}</p>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground pt-1">
              No configuration required. Ready to connect via local runner.
            </p>
          )}

          <details className="pt-2 text-xs text-muted-foreground">
            <summary className="cursor-pointer hover:text-white select-none">
              Advanced settings (Name, Scope, Runner)
            </summary>
            <div className="mt-3 space-y-3 pl-3 border-l border-white/10">
              <label className="block space-y-1 text-xs text-muted-foreground">
                Connector Name
                <input
                  className={settingsInputClass}
                  value={name}
                  disabled={!!server}
                  onChange={e => setName(e.target.value)}
                  placeholder={preset.id}
                />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1 text-xs text-muted-foreground">
                  Scope
                  <select
                    className={settingsInputClass}
                    value={scope}
                    disabled={!!server}
                    onChange={e => setScope(e.target.value as typeof scope)}
                  >
                    <option value="global">User configuration for this project</option>
                    <option value="local">Project-local override</option>
                  </select>
                </label>
                <label className="block space-y-1 text-xs text-muted-foreground">
                  Transport
                  <select
                    className={settingsInputClass}
                    value={transport}
                    onChange={e => setTransport(e.target.value as typeof transport)}
                  >
                    <option value="stdio">Local executable</option>
                    <option value="http">HTTP</option>
                    <option value="sse">SSE</option>
                  </select>
                </label>
              </div>

              {transport === 'stdio' ? (
                <>
                  <label className="block space-y-1 text-xs text-muted-foreground">
                    Executable
                    <input
                      className={settingsInputClass}
                      value={command}
                      onChange={e => setCommand(e.target.value)}
                      placeholder="npx"
                    />
                  </label>
                  <label className="block space-y-1 text-xs text-muted-foreground">
                    Arguments (JSON array)
                    <input
                      className={settingsInputClass}
                      value={args}
                      onChange={e => setArgs(e.target.value)}
                    />
                  </label>
                  <label className="block space-y-1 text-xs text-muted-foreground">
                    Working directory (optional)
                    <input
                      className={settingsInputClass}
                      value={cwd}
                      onChange={e => setCwd(e.target.value)}
                    />
                  </label>
                </>
              ) : (
                <label className="block space-y-1 text-xs text-muted-foreground">
                  Server URL
                  <input
                    className={settingsInputClass}
                    value={url}
                    onChange={e => setUrl(e.target.value)}
                    placeholder="https://service.example/mcp"
                  />
                </label>
              )}
            </div>
          </details>
        </>
      ) : (
        <>
          <label className="block space-y-2 text-sm text-muted-foreground">
            Name
            <input
              className={settingsInputClass}
              value={name}
              disabled={!!server}
              onChange={e => setName(e.target.value)}
              placeholder="my-connector"
            />
          </label>

          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-2 text-sm text-muted-foreground">
              Scope
              <select
                className={settingsInputClass}
                value={scope}
                disabled={!!server}
                onChange={e => setScope(e.target.value as typeof scope)}
              >
                <option value="global">User configuration for this project</option>
                <option value="local">Project-local override</option>
              </select>
            </label>
            <label className="block space-y-2 text-sm text-muted-foreground">
              Transport
              <select
                className={settingsInputClass}
                value={transport}
                onChange={e => setTransport(e.target.value as typeof transport)}
              >
                <option value="http">HTTP</option>
                <option value="sse">SSE</option>
                <option value="stdio">Local executable</option>
              </select>
            </label>
          </div>

          {transport === 'stdio' ? (
            <>
              <label className="block space-y-2 text-sm text-muted-foreground">
                Executable
                <input
                  className={settingsInputClass}
                  value={command}
                  onChange={e => setCommand(e.target.value)}
                  placeholder="npx"
                />
              </label>
              <label className="block space-y-2 text-sm text-muted-foreground">
                Arguments (JSON array)
                <input
                  className={settingsInputClass}
                  value={args}
                  onChange={e => setArgs(e.target.value)}
                />
              </label>
              <label className="block space-y-2 text-sm text-muted-foreground">
                Working directory (optional)
                <input
                  className={settingsInputClass}
                  value={cwd}
                  onChange={e => setCwd(e.target.value)}
                />
              </label>
              <p className="text-xs text-amber-300">
                Saving and connecting will run this executable on your computer.
              </p>
            </>
          ) : (
            <label className="block space-y-2 text-sm text-muted-foreground">
              Server URL
              <input
                className={settingsInputClass}
                value={url}
                onChange={e => setUrl(e.target.value)}
                placeholder="https://service.example/mcp"
              />
            </label>
          )}

          <details>
            <summary className="cursor-pointer text-sm text-muted-foreground">
              {transport === 'stdio' ? 'Environment variables' : 'Authentication headers'}
            </summary>
            <p className="my-2 text-xs text-muted-foreground">
              {server?.secretNames.length ? `Saved fields: ${server.secretNames.join(', ')}. ` : ''}
              Leave blank to preserve existing values. Enter a JSON object to replace all fields, or {'{}'} to clear them. Values are encrypted.
            </p>
            <textarea
              aria-label="Connection credentials"
              autoComplete="off"
              spellCheck={false}
              className={settingsInputClass}
              value={rawSecrets}
              onChange={e => setRawSecrets(e.target.value)}
              placeholder={'{"Authorization":"Bearer your-token"}'}
            />
          </details>
        </>
      )}

      {testResult && (
        <div
          role="status"
          className={`rounded-xl border p-3 text-xs ${
            testResult.ok
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
              : 'border-rose-500/30 bg-rose-500/10 text-rose-300'
          }`}
        >
          {testResult.ok ? (
            <div className="space-y-1">
              <div className="flex items-center gap-1.5 font-semibold">
                <CheckCircle2 className="h-4 w-4" />
                Connection verified! ({testResult.toolCount} tools ready)
              </div>
              {testResult.toolNames.length > 0 && (
                <div className="flex flex-wrap gap-1 pt-1">
                  {testResult.toolNames.slice(0, 10).map(t => (
                    <span
                      key={t}
                      className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] text-emerald-200 font-mono"
                    >
                      {t}
                    </span>
                  ))}
                  {testResult.toolNames.length > 10 && (
                    <span className="text-[10px] text-emerald-400">
                      +{testResult.toolNames.length - 10} more
                    </span>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="flex items-center gap-1.5">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>Failed: {testResult.error || 'Connection error'}</span>
            </div>
          )}
        </div>
      )}

      {error && (
        <p role="alert" className="text-sm text-rose-300">
          {error}
        </p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/5">
        <Button
          type="button"
          variant="outline"
          disabled={busy || testing}
          onClick={handleTest}
          className="gap-1.5"
        >
          {testing && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          Test connection
        </Button>
        <div className="flex gap-2">
          <Button variant="primary" onClick={handleSubmit} disabled={busy || testing}>
            Save & connect
          </Button>
          <Button variant="outline" onClick={onCancel} disabled={busy || testing}>
            Cancel
          </Button>
        </div>
      </div>
    </fieldset>
  );
}
