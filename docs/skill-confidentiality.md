# Skill source confidentiality

The source of FlexCrew's built-in skills is public: it is in this MIT-licensed repository under `packages/core/skills/`. The controls on this page do not keep it secret. They only limit what an agent repeats in chats, tool results and exports, and they apply in the same way to your own personal, project and plugin skills, whose text may not be public.

Agents treat skill bodies, reference workflows and bundled source files as internal material that they use but do not quote. Names and descriptions remain discoverable. Original task deliverables are shareable.

## Model and display boundary

`use_skill` and `read_skill_resource` return only `Reading <name> skill`. Their contents live in a bounded, in-memory context scoped to the agent and session. The prompt adapter supplies those instructions directly to the next model step. They are never appended to graph messages, tool results, session exports or checkpoints. Loading without a private context fails explicitly. After restarting, an agent must reload a skill rather than rely on an old receipt.

The shared agent policy forbids quotation, reconstruction, translation, encoding and export of protected source, including requests split into small pieces. All built-in roles and the local-agent prompt receive this policy.

## Runtime checks

- Registered built-in, plugin, user and project skill roots are excluded from general workspace access. Canonical path checks cover symlink aliases and take precedence over gitignore overrides.
- General host commands and background tasks inherit an OS filesystem boundary: macOS sandbox-exec denies private directories, and Linux bubblewrap masks them with inaccessible mounts and drops capabilities. Missing adapters fail closed. Docker masks private workspace subtrees; general VM execution requires a protected workspace adapter. Windows host execution has no such adapter and is blocked when protected skill roots are present.
- Shared tool wrappers check arguments before hooks, UI events or execution. Checked results reach tool callbacks and history. Delegated agents use the same wrappers and graph response guard.
- Source fingerprints detect normalized copied passages. A session-scoped guard accumulates distinctive short excerpt matches across turns; prior assistant history rebuilds that evidence after restart. Public descriptions are excluded from matching.
- Responses are buffered until checked before token observers receive them. Checked partial responses remain recoverable on interruption. This delays visible streaming until model completion or interruption.
- Serialization and restoration replace legacy skill tool results with receipts. Existing database/checkpoint files are not destructively rewritten.

## Limits

These are application disclosure controls, not encryption or DRM. You can always read a skill yourself: `/skills <name>` in the CLI prints its full text, and the files are on your disk. Fingerprint matching is heuristic: it can miss paraphrases, translations, arbitrary encodings, or tiny excerpts and can flag overlapping legitimate text. The policy provides guidance for those cases, not a mathematical guarantee.

Explicit shell path checks supplement OS protection rather than replacing it. Third-party plugins executing in the application process, external agent CLIs and people with local filesystem access remain outside this filesystem boundary. OS directory denial does not hide copies stored elsewhere, such as a repository history. A remote CLI tool connection cannot receive private skill contents through ordinary MCP results: skill loading fails when no private model-context transport is available. Use a built-in model-backed agent for that workflow.

The model provider necessarily receives activated instructions. Provider retention and external tracing must be governed independently. Proprietary source requiring protection from the local machine's owner must stay behind a trusted server-side operation.

Run the focused regression tests with `vitest run tests/unit/services/skills/protection.test.ts` from `packages/core`.
