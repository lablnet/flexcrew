import { useState, useRef, useEffect } from 'react';
import type { IntegrationSnapshot, McpSettingsInput } from '../../../shared/types/settings.js';
import type { ConnectorPreset, ConnectorTestResult } from '@flexcrew/core/types/connectors.js';
import { smoothScroll } from '../lib/accessibility/accessibilityController.js';
type Server = IntegrationSnapshot['servers'][number];

export function useConnectorSetup({
  preset,
  server,
  revision,
  onTest,
  onSave,
}: {
  preset?: ConnectorPreset | null;
  server?: Server;
  revision: string;
  onTest: (input: McpSettingsInput) => Promise<ConnectorTestResult>;
  onSave: (input: McpSettingsInput) => void;
}) {
  const formRef = useRef<HTMLFieldSetElement>(null);

  useEffect(() => {
    requestAnimationFrame(() => {
      formRef.current?.scrollIntoView({ behavior: smoothScroll(), block: 'start' });
    });
  }, [preset?.id, server?.name]);

  const [name, setName] = useState(server?.name ?? preset?.id ?? '');
  const [scope, setScope] = useState<'global' | 'local'>(server?.scope ?? 'global');
  const [transport, setTransport] = useState<'stdio' | 'http' | 'sse'>(
    server?.transport ?? preset?.transport ?? 'http'
  );
  const [command, setCommand] = useState(server?.command ?? preset?.command ?? '');
  const [args, setArgs] = useState(JSON.stringify(server?.args ?? preset?.defaultArgs ?? []));
  const [cwd, setCwd] = useState(server?.cwd ?? '');
  const [url, setUrl] = useState(server?.url ?? preset?.defaultUrl ?? '');
  const [fieldValues, setFieldValues] = useState<Record<string, string>>({});
  const [rawSecrets, setRawSecrets] = useState('');
  const [error, setError] = useState('');
  const [oauthJson, setOauthJson] = useState(
    server?.oauth ? JSON.stringify(server.oauth, null, 2) : ''
  );

  const buildPayload = (): McpSettingsInput => {
    let parsedArgs: string[] = [];
    if (transport === 'stdio') {
      try {
        parsedArgs = JSON.parse(args);
        if (!Array.isArray(parsedArgs) || parsedArgs.some((a) => typeof a !== 'string')) {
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
        if (
          !parsed ||
          typeof parsed !== 'object' ||
          Array.isArray(parsed) ||
          Object.values(parsed).some((v) => typeof v !== 'string')
        ) {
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
      oauth: transport === 'stdio' || !oauthJson.trim() ? null : JSON.parse(oauthJson),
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

  return {
    formRef,
    name,
    setName,
    scope,
    setScope,
    transport,
    setTransport,
    command,
    setCommand,
    args,
    setArgs,
    cwd,
    setCwd,
    url,
    setUrl,
    fieldValues,
    setFieldValues,
    rawSecrets,
    setRawSecrets,
    error,
    oauthJson,
    setOauthJson,
    handleTest,
    handleSubmit,
  };
}
