# Skill source confidentiality

Skill bodies, reference workflows and bundled source files are private agent implementation material. Public names and descriptions remain discoverable. Original task deliverables are shareable.

## Model and display boundary

`use_skill` and `read_skill_resource` return only `Reading <name> skill`. Their contents live in a bounded, in-memory context scoped to the agent and session. The prompt adapter supplies those instructions directly to the next model step. They are never appended to graph messages, tool results, session exports or checkpoints. Loading without a private context fails explicitly. After restarting, an agent must reload a skill rather than rely on an old receipt.

The shared agent policy forbids quotation, reconstruction, translation, encoding and export of protected source, including requests split into small pieces. All built-in roles and the local-agent prompt receive this policy.

## Runtime checks

- Registered built-in, plugin, user and project skill roots are excluded from general workspace access. Canonical path checks cover symlink aliases and take precedence over gitignore overrides.
- General host commands and background tasks inherit an OS filesystem boundary: macOS sandbox-exec denies private directories, and Linux bubblewrap masks them with inaccessible mounts and drops capabilities. Missing adapters fail closed. Docker masks private workspace subtrees; general VM execution requires a protected workspace adapter. Windows host execution currently has no such adapter and is blocked when protected skill roots are present.
- Shared tool wrappers check arguments before hooks, UI events or execution. Checked results reach tool callbacks and history. Delegated agents use the same wrappers and graph response guard.
- Source fingerprints detect normalized copied passages. A session-scoped guard accumulates distinctive short excerpt matches across turns; prior assistant history rebuilds that evidence after restart. Public descriptions are excluded from matching.
- Responses are buffered until checked before token observers receive them. Checked partial responses remain recoverable on interruption. This delays visible streaming until model completion or interruption.
- Serialization and restoration replace legacy skill tool results with receipts. Existing database/checkpoint files are not destructively rewritten.

## Limits

These are application disclosure controls, not encryption or DRM. Fingerprint matching is heuristic: it can miss paraphrases, translations, arbitrary encodings, or tiny excerpts and can flag overlapping legitimate text. The policy provides guidance for those cases, not a mathematical guarantee.

Explicit shell path checks supplement OS protection rather than replacing it. Third-party plugins executing in the application process, external agent CLIs and people with local filesystem access remain outside this filesystem boundary. OS directory denial does not hide copies stored elsewhere, such as a repository history. A remote CLI tool connection cannot receive private skill contents through ordinary MCP results: skill loading fails when no private model-context transport is available. Use a built-in model-backed agent for that workflow.

The model provider necessarily receives activated instructions. Provider retention and external tracing must be governed independently. Proprietary source requiring protection from the local machine's owner must stay behind a trusted server-side operation.

Run the focused regressions with `vitest run tests/unit/services/skills/protection.test.ts` from `packages/core`.
