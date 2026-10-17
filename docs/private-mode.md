# Desktop private mode

Private mode requires a saved, enabled local Ollama or OpenAI-compatible model at a loopback endpoint. The host probes the server afresh before enabling and on each preferences save while active. Ollama must report a nonempty installed model, without remote-model metadata or cloud-tag variants. Compatible servers must report the selected model through `/models`; users must configure them for local inference. Listing a model cannot independently prove how a separate server performs inference. For additional Ollama hardening, its [official local-only configuration](https://docs.ollama.com/faq#how-do-i-disable-ollamas-cloud-features) supports `OLLAMA_NO_CLOUD=1` or `disable_ollama_cloud` in the server configuration, followed by restarting Ollama. FlexCrew does not modify that separately running server.

## User controls

Open **Settings → Privacy**. Choose the local model, check its availability, enable private mode, and **Save & restart**. Privacy policy changes always restart the desktop. Saving is refused while any chat, side chat, schedule or background task is running. The local server is probed only when private mode is turned on or its model is switched; other saves work while it is stopped. Clicking the rail badge offers a one-step **Turn off & restart**. Restart uses normal shutdown to stop managed browser views, terminals, tests, preview servers, voice runtimes and hosts. The active policy is loaded before restoring work on startup; a missing model never disables the policy or enables cloud fallback.

| Channel | Default | Exception |
| --- | --- | --- |
| Model requests | Selected local model only | None |
| Built-in browser | Blocked | Exact domains, explicit wildcard subdomains, or all websites |
| Host services | Only the configured inference endpoint | None |
| Shell and descendants | Offline OS sandbox | Allow internet to any server |
| Native guest internet | Blocked | Shell internet must be enabled; existing operation approval still applies |
| External browser/app automation, computer use, remote sessions, executable plugins, MCP connectors | Unavailable | Disable private mode to use them |
| Web search and reading web pages | Unavailable (the tool says private mode blocked it) | **Allow web tools**: only these two tools may connect, for the length of each call; it grants nothing to browser, shell, models or other services |
| Speech | Installed offline Whisper/Kokoro only | None; no cloud/system fallback |

Exact domains do not include subdomains. `*.example.com` allows subdomains but not the apex. Login and asset domains require separate entries. An optional port restricts a rule to that port, for example `localhost:5173` or `[::1]:3000`. Local development sites also require an entry. Browser proxy profiles are replaced by the local filtering proxy while private mode is active. Plain HTTP WebSocket upgrades are refused; secure WebSockets use checked CONNECT tunnels.

The desktop rail shows **Private · Offline** or **Private · Internet exceptions**. These describe FlexCrew-controlled operations, not the whole computer. The local model server and other applications run independently. Internet exceptions can transmit data; unrestricted shell internet cannot distinguish a package download from an arbitrary API request. Chat retention and disk encryption are separate concerns.

## Enforcement

- `services/privacy/policy.ts`: schemas and pure policy decisions; model locality, domain normalization, browser URL checks.
- `services/privacy/runtime.ts`: host-installed immutable policy snapshot; model and capability gates.
- `services/privacy/nodeBoundary.ts` installs and restores the process-wide Node boundary, one file per channel under `services/privacy/boundary/`: `tcp.ts`, `dns.ts`, `udp.ts` and `process.ts` (subprocesses), with the shared contexts in `context.ts` (`withPrivateBrowserNetwork` for the filtering proxy, `withPrivateWebNetwork` for web tools, `withPrivateNativeRuntime` for the hypervisor). This complements model/transport checks rather than trusting tool descriptions or command-name matching. `webAccess.ts` (`withPrivateWebAccess`) is the only way the web search and read-URL tools open connections.
- `processBoundary.ts`: inherited subprocess isolation, including terminal PTYs. macOS uses deny-by-default Seatbelt without network/socket/Mach-service access when internet is blocked; Linux uses bubblewrap with a network namespace and hidden host IPC directories. Saved settings remain protected even with shell internet enabled. The workspace filesystem layer also refuses access to those settings, including symlink aliases. Host shell execution fails closed where isolation is unavailable, including Windows. Synchronous process convenience APIs are unavailable in private mode.
- Desktop `privacy/browserProxy.ts`: destination-filtering HTTP/CONNECT proxy for browser sessions. Browser exceptions are scoped to this proxy and never grant internet to host SDKs. Chromium DNS resolution and direct WebRTC UDP are disabled in private mode. Browser `onBeforeRequest` checks compose with existing request handlers rather than replacing their restrictions.
- Native runtime startup has a narrow trusted-process exemption: its existing validated hypervisor driver enforces guest networking. The manager rejects guest network requests while private mode forbids shell internet. User commands never receive this exemption.
- The offline voice worker has its own network boundary and loads model files locally.

Private mode is currently a desktop feature. It does not change standalone CLI or hosted web/server policies.

## Verification

Tests should cover both policy decisions and observable networking: reject missing/remote/cloud models, stale readiness and crafted website suffixes; prevent cloud model calls after construction and tool binding; enforce redirects/resources and retained browser guards; block host TCP, DNS and UDP despite browser/shell exceptions; exercise a real subprocess and descendant against a local listener; verify native guest network denial; preserve normal mode behaviour. Platform sandbox availability and packaged Electron browser behaviour need validation on each release platform.
