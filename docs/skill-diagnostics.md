# Skill diagnostics

New to skills? Start with the [skills user guide](skills.md).

Open **Settings → Skills** in the desktop app, search for a skill, then select it. The report is scoped to the current agent, model and workspace. The catalog includes installed skills even when the current role cannot execute them, so the reason remains visible.

Opening the catalog or selecting a skill does not boot the VM. **Run checks** starts a bounded, network-isolated dependency probe in the same native guest used by skill execution. It shares no host directories, runs no bundled skill scripts and installs nothing. Checks are serialized against active tasks and settings changes. Successful reports show when dependencies were last verified; refresh or recheck after updating packages or changing the runtime.

| Status | Meaning |
| --- | --- |
| Not checked | Guest dependencies have not been verified. |
| Instructions only | The skill has no executable scripts, or the selected role can only read its instructions. |
| Ready | Every bundled operation passed its declared interpreter and dependency checks. This does not mean the scripts themselves were executed. |
| Partly ready | Some operations passed, while others remain blocked or unverified. |
| Blocked | Permissions, runtime availability, invalid declarations, or missing dependencies prevent execution. |

Dependency checks are per operation. For example, document creation can be ready while rendering is blocked by missing LibreOffice. Executable aliases such as `libreoffice|soffice` and complete alternative groups such as Poppler OR PyMuPDF are respected. Python checks inspect installed distribution metadata in an isolated interpreter; they do not import third-party packages or validate each package's behavior.

Network approval for actual script execution remains separate. A skill declaring network access never receives network permission merely because diagnostics passed. External agent CLIs that cannot use FlexCrew's tools are shown as blocked. Finance and DataHub do not gain skill execution tools through this view.

Reports expose public metadata, dependency requirements, check results and repair guidance. They never return skill bodies, bundled source or raw guest stdout/stderr over IPC.

The native runtime is installed separately, so a new installation reports it as unavailable. Diagnostics explain that blocker; they do not install a VM runtime. See [VM execution](vm_execution.md#build-and-install-the-native-runtime).

## Verification

- Core: `vitest run tests/unit/services/skills/diagnostics.test.ts tests/unit/execution/skillWorkspace.test.ts` from `packages/core`.
- Desktop smoke: `pnpm --filter @flexcrew/desktop test:skills` after installing the normal workspace dependencies. Uses a fresh temporary app home and real desktop IPC.
- Interactive renderer fixture: `pnpm --filter @flexcrew/desktop preview:skills`, then open the printed local URL. This uses sample data to exercise the actual view and hook without a VM; its results are not evidence of native guest availability.
