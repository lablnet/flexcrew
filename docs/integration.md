# Connected apps in Cowork

Use connected email, calendars, meetings and CRM tools directly in **Cowork**, alongside documents, files, research and skills. There is no separate Integration tab. Functionality depends on a configured, working MCP connector; a catalog preset alone does not establish a provider connection.

## Start a conversation

Open Cowork, choose its workspace, then configure services under **Settings → Connectors**. Ask, for example: “Summarize tomorrow’s meetings and draft a preparation document.” Use the existing attachment picker to supply local files.

```sh
flexcrew --mode cowork --project /path/to/workspace "Summarize this week's meetings"
```

Use `FLEXCREW_MODE=cowork` for environment-based configuration. Earlier `--mode integration` / `FLEXCREW_MODE=integration` invocations alias Cowork. Existing `integration-*` conversations appear in Cowork recents and reopen without renaming or discarding history. Select the same workspace folder to reuse its workspace-specific connector configuration and credentials.

API/Ollama models and supported desktop local CLI tool bridges can use the configured connector tools. Local CLI providers without the bridge can still perform their normal Cowork tasks but do not gain connector tools; bridge restrictions may omit subagent delegation.

## Access and approvals

| Capability | Behavior |
| --- | --- |
| Connector tools | Discovered from configured connections; every invocation requires explicit approval |
| Documents, research, skills and VM tools | Keep their existing Cowork capabilities and policies |
| Local files | Workspace/connected-path reads and metadata; document generation uses Cowork's existing tools |
| Additional files or folders | Approval grants the exact path for the conversation; selecting a file does not grant its parent directory |
| Ignored files and symlinks | Ignored paths remain blocked; canonical boundaries also cover not-yet-created paths |
| Runtime configuration and credentials | Manage through Settings, outside general file access |
| Shell and Git | Cowork retains its VM execution policy and coding handoffs; adding connectors does not grant host shell/Git access |
| Raw MCP dispatch | `mcp_call` is excluded; use discovered, permission-checked connector tools |
| Domain helpers | Inherit the parent's workspace, available connector tools and restrictions; no recursive connector-helper delegation |

Act mode, automatic approval, allow rules and the ordinary subagent shortcut do not bypass explicit connector or additional-path approval. Deny rules still apply. Other Cowork approvals retain their usual Ask/Act behavior.

Installed MCP servers remain trusted external programs/services with their own scopes and permissions. Workspace boundaries apply to FlexCrew's file tools rather than sandboxing external MCP servers. Connector arguments are shown before invocation.

Ask Cowork to use an `email`, `calendar`, `meetings` or `crm` helper for focused subtasks. The internal `integration` role is a general connector helper, not a separate user-facing mode. Helpers receive only connectors available to the parent and cannot recover blocked tools or expand execution privileges.

## API credentials

Connector configuration can live in the per-user workspace store or in a project-local override. Desktop API credentials are stored with OS encryption; configuration files contain opaque references. New references are bound to the workspace, and legacy references are bound on first use. Copying a bound reference into another workspace does not grant access. Re-enter credentials there instead.

Changing a connector endpoint or executable requires re-entering credentials rather than silently forwarding existing values. Removing/replacing a desktop configuration cleans up unused credential references while retaining references shared by either config scope. The CLI's explicit environment/header credentials remain in owner-only workspace configuration files; do not commit secrets in project-local configuration.

## HTTP/SSE OAuth

Managed sign-in supports **public native OAuth clients** using authorization-code flow with PKCE. Register your own native client with the provider. It must support loopback redirect URIs using `http://127.0.0.1:<ephemeral-port>/callback` and PKCE S256. Confidential web-client secrets, server-to-server grants, automatic client registration, and arbitrary provider-specific flows are not implemented by this client.

For an HTTP/SSE connector, enter this in the optional OAuth configuration field:

```json
{
  "clientId": "your-public-native-client-id",
  "authorizationUrl": "https://provider.example/oauth/authorize",
  "tokenUrl": "https://provider.example/oauth/token",
  "revocationUrl": "https://provider.example/oauth/revoke",
  "scopes": ["email:read", "calendar:read"]
}
```

Use the actual provider's documented endpoints and scope names. `revocationUrl` is optional. The OAuth and MCP endpoints must use HTTPS; only the local callback uses HTTP. Endpoint URLs may include documented provider options such as requesting offline access. Configure no client secrets in this JSON.

Save the connector, then select **Sign in / reconnect** under Active Connections. The browser opens the provider's consent screen. Sign-in expires after two minutes; denying consent or cancelling preserves an existing connection. A successful callback must match the random state and exchange the PKCE verifier before credentials are saved. The button also serves as initial sign-in.

Tokens are stored separately for each user home, workspace, connector name, MCP resource, and OAuth configuration. Desktop uses OS encryption; the CLI uses owner-only files. Access tokens refresh before expiry when a refresh token is available. Concurrent refreshes share one request. Refresh failures preserve the previous saved state and require correction or sign-in; failed SaaS tool actions are not automatically replayed. A late refresh cannot undo account disconnect.

Select **Disconnect account** to clear local credentials and request provider revocation when configured. If revocation fails or no revocation endpoint exists, also revoke the app in the provider account. Removing a managed OAuth connector disconnects it first. Stdio connectors such as existing provider-specific presets continue to manage authentication themselves; the managed HTTP flow does not replace those implementations.

CLI setup and account controls:

```sh
flexcrew connector add mail https://service.example/mcp --transport http --project /path/to/workspace --oauth '{"clientId":"native-id","authorizationUrl":"https://provider.example/authorize","tokenUrl":"https://provider.example/token","scopes":["email:read"]}'
flexcrew connector sign-in mail --project /path/to/workspace
flexcrew connector test mail --project /path/to/workspace
flexcrew connector sign-out mail --project /path/to/workspace
```

The CLI opens the system browser. Desktop-encrypted OAuth state requires desktop to unlock it; it is not silently downgraded to plaintext by the CLI.

## Verification

```sh
pnpm --filter @flexcrew/core test:integration
pnpm --filter @flexcrew/core test:integration:native
pnpm build
pnpm --filter @flexcrew/desktop typecheck
```

Native service tests require Node 22.18+ and exercise actual token persistence, endpoint validation, refresh behavior, disconnect races, and policy intersections. The browser callback test requires a localhost listener and reports a skip if the environment blocks it. Unit tests cover file approvals, symlink escapes, ignored/private paths, connector/Git decisions, helper restrictions, deny rules, and bypass prevention.

Before release, manually verify desktop mode switching, new sessions/recents, local-file attachments, denial/approval prompts, helper tool calls, and sign-in/refresh/disconnect against a real configured provider. Current consolidation verification: the monorepo build, core build, desktop type checks, focused Cowork connector/approval tests and native history/policy checks pass. The native OAuth callback test is skipped where localhost listeners are blocked. The broader core suite reported four storage migration/schedule assertion failures; those are tracked separately from the Cowork connector checks. Manual desktop/provider verification still requires an environment with the Electron native binding and localhost access.
