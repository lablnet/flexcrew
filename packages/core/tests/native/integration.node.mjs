import { registerHooks } from 'node:module';
import { existsSync, mkdtempSync, rmSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { test, afterEach, after } from 'node:test';

// Exercise dependency-free application services directly from TypeScript on Node 22.18+.
registerHooks({
  resolve(specifier, context, next) {
    if (specifier.endsWith('.js') && specifier.startsWith('.') && context.parentURL) {
      const source = new URL(specifier.slice(0, -3) + '.ts', context.parentURL);
      if (existsSync(fileURLToPath(source))) return next(source.href, context);
    }
    return next(specifier, context);
  },
});
const { ConnectorOAuth, validateConnectorOAuth } =
  await import('../../src/services/connectors/oauth.ts');
const { ConnectorTokenStore, setConnectorSecretCodec } =
  await import('../../src/services/connectors/tokenStore.ts');
const { isIntegrationConfig, INTEGRATION_TOOLS, integrationToolAllowed } =
  await import('../../src/services/connectors/agentPolicy.ts');
const base = mkdtempSync(path.join(tmpdir(), 'integration-test-'));
const previousHome = process.env.FLEXCREW_HOME;
process.env.FLEXCREW_HOME = path.join(base, 'home');
const nativeFetch = globalThis.fetch;
const config = {
  transport: 'http',
  url: 'https://mcp.example.test/mcp',
  oauth: {
    clientId: 'native-client',
    authorizationUrl: 'https://auth.example.test/authorize',
    tokenUrl: 'https://auth.example.test/token',
    revocationUrl: 'https://auth.example.test/revoke',
    scopes: ['email:read'],
  },
};
let count = 0;
const fixture = () => {
  const root = path.join(base, `workspace-${++count}`);
  return {
    root,
    store: new ConnectorTokenStore(root, 'mail', config),
    client: new ConnectorOAuth(root, 'mail', config),
  };
};
afterEach(() => {
  globalThis.fetch = nativeFetch;
  setConnectorSecretCodec(undefined);
});
after(() => {
  if (previousHome === undefined) delete process.env.FLEXCREW_HOME;
  else process.env.FLEXCREW_HOME = previousHome;
  rmSync(base, { recursive: true, force: true });
});

test('Integration and all four domain helpers share the same policy boundary', () => {
  for (const role of ['integration', 'email', 'calendar', 'meetings', 'crm'])
    assert.equal(isIntegrationConfig({ role }), true);
  assert.equal(isIntegrationConfig({ role: 'cowork', agentMode: 'cowork' }), false);
  assert.equal(isIntegrationConfig({ role: 'coding', agentMode: 'build' }), false);
  assert(INTEGRATION_TOOLS.includes('read_file'));
  assert(!INTEGRATION_TOOLS.includes('delegate_to_coding'));
  assert(!INTEGRATION_TOOLS.includes('mcp_call'));
});

test('OAuth requires explicit HTTPS endpoints and a public client ID', () => {
  for (const oauth of [
    { ...config.oauth, clientId: '' },
    { ...config.oauth, tokenUrl: 'http://auth.test/token' },
    { ...config.oauth, authorizationUrl: undefined },
    { ...config.oauth, scopes: ['two words'] },
  ])
    assert.throws(() => validateConnectorOAuth(oauth));
  assert.throws(() => new ConnectorOAuth(base, 'mail', { ...config, url: 'http://mcp.test' }));
});

test('tokens are isolated by workspace, connector name, resource, and OAuth client', () => {
  const { root, store } = fixture();
  store.save({ accessToken: 'workspace-A' });
  assert.equal(new ConnectorTokenStore(root, 'mail', config).read().accessToken, 'workspace-A');
  for (const other of [
    new ConnectorTokenStore(root + '-other', 'mail', config),
    new ConnectorTokenStore(root, 'crm', config),
    new ConnectorTokenStore(root, 'mail', { ...config, url: 'https://other.test' }),
    new ConnectorTokenStore(root, 'mail', {
      ...config,
      oauth: { ...config.oauth, clientId: 'other' },
    }),
  ])
    assert.equal(other.read(), undefined);
});

test('desktop encryption codec protects persisted token contents', () => {
  const { store } = fixture();
  setConnectorSecretCodec({
    encode: (s) => Buffer.from(s).toString('base64'),
    decode: (s) => Buffer.from(s, 'base64').toString(),
  });
  store.save({ accessToken: 'sensitive-access-token' });
  assert.equal(store.read().accessToken, 'sensitive-access-token');
  setConnectorSecretCodec(undefined);
  assert.throws(() => store.read(), /desktop/);
});

test('CLI token documents have owner-only permissions', () => {
  const { root, store } = fixture();
  store.save({ accessToken: 'private' });
  const projects = path.join(base, 'home', 'projects');
  const project = readdirSync(projects).find(
    (name) => JSON.parse(readFileSync(path.join(projects, name, 'meta.json'))).projectRoot === root
  );
  const directory = path.join(projects, project, 'connector-auth');
  assert.equal(statSync(path.join(directory, readdirSync(directory)[0])).mode & 0o777, 0o600);
});

test('valid access tokens do not make token endpoint requests', async () => {
  const { client, store } = fixture();
  store.save({ accessToken: 'valid', expiresAt: Date.now() + 60000 });
  globalThis.fetch = () => {
    throw new Error('Unexpected network call');
  };
  assert.equal(await client.accessToken(), 'valid');
});

test('expired tokens refresh once across concurrent requests and preserve refresh tokens', async () => {
  const { client, store } = fixture();
  store.save({ accessToken: 'old', refreshToken: 'refresh', expiresAt: 1 });
  let calls = 0;
  globalThis.fetch = async (_url, init) => {
    calls++;
    assert.equal(init.body.get('refresh_token'), 'refresh');
    return Response.json({ access_token: 'new', token_type: 'Bearer', expires_in: 3600 });
  };
  assert.deepEqual(await Promise.all([client.accessToken(), client.accessToken()]), ['new', 'new']);
  assert.equal(calls, 1);
  assert.equal(store.read().refreshToken, 'refresh');
});

test('failed refresh preserves credentials and does not expose provider response bodies', async () => {
  const { client, store } = fixture();
  store.save({ accessToken: 'old', refreshToken: 'keep', expiresAt: 1 });
  globalThis.fetch = async () => new Response('SECRET-TOKEN', { status: 401 });
  await assert.rejects(client.accessToken(), /OAuth token exchange failed \(401\)/);
  assert.equal(store.read().refreshToken, 'keep');
});

test('disconnect removes local credentials even when provider revocation fails', async () => {
  const { client, store } = fixture();
  store.save({ accessToken: 'old', refreshToken: 'refresh' });
  globalThis.fetch = async () => new Response('', { status: 503 });
  await assert.rejects(client.signOut(), /Disconnected locally/);
  assert.equal(store.read(), undefined);
});

test('a late refresh cannot resurrect disconnected credentials', async () => {
  const { client, store } = fixture();
  store.save({ accessToken: 'old', refreshToken: 'refresh', expiresAt: 1 });
  let finish;
  globalThis.fetch = async (url) =>
    url.endsWith('/revoke')
      ? new Response('', { status: 200 })
      : new Promise((resolve) => {
          finish = resolve;
        });
  const pending = client.accessToken();
  await client.signOut();
  finish(Response.json({ access_token: 'late', token_type: 'Bearer' }));
  await assert.rejects(pending, /credentials changed/);
  assert.equal(store.read(), undefined);
});

test('native sign-in validates state, uses PKCE, and persists exchanged tokens', async (t) => {
  const { client, store } = fixture();
  let challenge;
  globalThis.fetch = async (url, init) => {
    if (String(url).startsWith('http://127.0.0.1:')) return nativeFetch(url, init);
    assert.equal(init.body.get('grant_type'), 'authorization_code');
    assert.equal(init.body.get('code'), 'user-approved-code');
    const { createHash } = await import('node:crypto');
    assert.equal(
      createHash('sha256').update(init.body.get('code_verifier')).digest('base64url'),
      challenge
    );
    return Response.json({
      access_token: 'signed-in',
      token_type: 'Bearer',
      refresh_token: 'refresh',
    });
  };
  try {
    await client.signIn(async (url) => {
      const auth = new URL(url);
      challenge = auth.searchParams.get('code_challenge');
      assert.equal(auth.searchParams.get('code_challenge_method'), 'S256');
      const callback = new URL(auth.searchParams.get('redirect_uri'));
      callback.searchParams.set('state', 'wrong');
      assert.equal((await fetch(callback)).status, 400);
      callback.searchParams.set('state', auth.searchParams.get('state'));
      callback.searchParams.set('code', 'user-approved-code');
      assert.equal((await fetch(callback)).status, 200);
    });
  } catch (error) {
    if (error.code === 'EPERM') {
      t.skip('Environment blocks localhost listeners; run this test on a development machine.');
      return;
    }
    throw error;
  }
  assert.equal(store.read().accessToken, 'signed-in');
});

test('cancelled sign-in does not overwrite an existing connection', async () => {
  const { client, store } = fixture();
  store.save({ accessToken: 'keep' });
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(
    client.signIn(async () => {
      throw new Error('Must not open browser');
    }, controller.signal),
    /aborted/
  );
  assert.equal(store.read().accessToken, 'keep');
});

test('tool allow/deny limits intersect connector capabilities and survive helper delegation', () => {
  const connectors = ['mcp_mail_read', 'mcp_crm_write'];
  assert.equal(integrationToolAllowed({}, 'mcp_mail_read', connectors), true);
  assert.equal(
    integrationToolAllowed({ allowedTools: ['read_file'] }, 'mcp_mail_read', connectors),
    false
  );
  assert.equal(
    integrationToolAllowed({ disallowedTools: ['MCP_MAIL_READ'] }, 'mcp_mail_read', connectors),
    false
  );
  assert.equal(integrationToolAllowed({ isSubagent: true }, 'spawn_subagent', connectors), false);
  assert.equal(integrationToolAllowed({}, 'mcp_unknown_shell', connectors), false);
  assert.equal(integrationToolAllowed({}, 'delegate_to_coding', connectors), false);
  assert.equal(
    integrationToolAllowed(
      { isSubagent: true, disallowedTools: ['run_shell'] },
      'run_shell',
      connectors
    ),
    false
  );
});

test('Legacy Integration sessions reopen in Cowork and stay out of Code recents', async () => {
  const {
    sessionModeForName,
    filterSessionsForTab,
    defaultSessionName,
    freshSessionName,
    isCodeSessionName,
  } = await import('../../src/utils/sessionNames.ts');
  assert.equal(sessionModeForName('integration-email-followup'), 'cowork');
  assert.equal(isCodeSessionName('integration-email-followup'), false);
  const sessions = [{ name: 'integration-email-followup' }, { name: 'code-debug' }];
  assert.deepEqual(filterSessionsForTab('cowork', sessions), [sessions[0]]);
  assert.deepEqual(filterSessionsForTab('code', sessions), [sessions[1]]);
  assert.match(defaultSessionName('cowork'), /^cowork-/);
  assert.match(freshSessionName('cowork'), /^cowork-/);
});

test('disconnect also invalidates a sign-in that started without saved credentials', () => {
  const { store } = fixture();
  const initial = store.revision();
  store.clear();
  assert.throws(
    () => store.saveIfUnchanged({ accessToken: 'late-first-login' }, initial),
    /credentials changed/
  );
  assert.equal(store.read(), undefined);
});

test('disconnect clears locked encrypted state locally', async () => {
  const { store, client } = fixture();
  setConnectorSecretCodec({
    encode: (s) => Buffer.from(s).toString('base64'),
    decode: (s) => Buffer.from(s, 'base64').toString(),
  });
  store.save({ accessToken: 'locked' });
  setConnectorSecretCodec(undefined);
  await assert.rejects(client.signOut(), /desktop/);
  assert.equal(store.read(), undefined);
});

test('legacy mode requests map to Cowork and unknown modes never grant Build access', async () => {
  const { normalizeAgentMode } = await import('../../src/utils/agentModes.ts');
  assert.equal(normalizeAgentMode('integration'), 'cowork');
  assert.equal(normalizeAgentMode('cowork'), 'cowork');
  assert.equal(normalizeAgentMode('build'), 'build');
  assert.throws(() => normalizeAgentMode('unknown'), /Unsupported agent mode/);
});
