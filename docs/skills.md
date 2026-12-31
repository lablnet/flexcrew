# Agent skills: getting started

Skills give your agent a repeatable way to approach a task. A skill combines a short public name and description with focused instructions, optional reference material, and optional scripts. FlexCrew includes **100+ built-in skills**, alongside plugin, personal, and project skills.

Use a skill when you want a consistent process for research, code review, data analysis, a document workflow, or a recurring business deliverable. A skill guides the agent; it does not grant additional tools or permissions.

## Start with a skill

1. Open a supported desktop conversation. Use **Code** or **Cowork** when the task needs their capabilities.
2. Type **@**, search by skill name or task, and select an entry.
3. Describe the result you want. Supply the files, audience, constraints, and any validation you expect.
4. Follow the agent’s activity and review the result. For tasks that create files, inspect the actual deliverable before sharing it.

For example:

```text
@data-analysis Review this CSV for missing values and unusual trends.
Explain the findings and suggest charts without filling in missing values.
```

You can also describe a task naturally and let the agent discover a relevant skill. In the CLI, `/skills` lists the skills designated for the current role and `/skills <name>` shows that skill's source, location and full instructions in your terminal. Neither command executes the skill.

When a skill is loaded, activity displays a short receipt such as **Reading data-analysis skill**. The instructions go to the configured model and are not shown as a tool result.

## What is in the library?

| Work | Example skills | What to expect |
| --- | --- | --- |
| Research and writing | `deep-research`, `research-report`, `email-drafter` | A focused approach to gathering evidence, organizing findings, and drafting. |
| Documents and presentations | `docx`, `pdf`, `pptx`, `xlsx` | Format-specific workflows; file creation, conversion, and rendering depend on permitted tools and runtime support. |
| Data | `data-analysis`, `data-science`, `data-cleaning` | Descriptive analysis, experiments/modeling workflows, or a dedicated cleaning task. Choose the scope that matches your question. |
| Software engineering | `code-review`, `bug-triage`, `test-writer`, `refactor-plan` | Investigation, implementation guidance, and relevant verification steps. |
| Reusable deliverables | `template-project-tracker`, `template-invoice`, `template-financial-budget` | Workflow blueprints and, for some templates, scripts that take explicit input data. |

The generated **FlexCrew guide** is also loaded automatically for general agent roles. It explains the active agent’s capabilities and how to use skills and delegation. It is not a separate catalog entry. Finance and DataHub use their dedicated prompts and narrower tool boundaries.

Ask an agent what FlexCrew can do, where a setting is or how to connect an app, and it loads the built-in **flexcrew-app** skill first. That skill describes the app itself: every Settings section (Connectors for connected apps, Plugins, Skills, Voice and so on), the panes beside a chat, the modes and the slash commands. Agents point you to the screen that does the job, not to config files, and say something happened only when a tool result says so.

## Check readiness in Settings

Open **Settings → Skills**, search for a skill, and select it.

- **Checking for: Chat agent** identifies the current diagnostic context. It does not mean the skill belongs exclusively to Chat.
- **Supported agents** shows the roles declared by the skill. An unrestricted skill shows all skill-enabled agents.
- The report also considers actual role permissions, configured tools, model transport, and runtime availability. Declared support does not override these boundaries.

| Status | Meaning | Next step |
| --- | --- | --- |
| Instructions only | No bundled executable operations, or this agent can read guidance but cannot run its scripts. | Use its guidance with permitted tools, or choose an appropriate agent for execution. |
| Not checked | Dependencies have not been verified. | Run checks once a native VM is installed and configured. |
| Ready | All bundled operations passed their declared interpreter and dependency checks. | Execute the requested operation, then validate its result. A readiness check does not run the script. |
| Partly ready | Some operations passed while others remain blocked or unverified. | Inspect the per-operation report. Creation and rendering may need different dependencies. |
| Blocked | Permissions, transport, dependencies, or runtime availability prevent execution. | Read the blocker and repair guidance before retrying. |

Opening the catalog does not start the VM. **Run checks** may start a configured native VM for a bounded dependency probe. It does not run the skill scripts, install packages, access the network, or share host folders. Check timestamps help you decide when to recheck after changing the runtime.

## Runtime availability

Skills with scripts need FlexCrew's native VM runtime, which exists for macOS (Apple Silicon), Linux and Windows and is **installed separately** from the app: see [Build and install the native runtime](vm_execution.md#build-and-install-the-native-runtime). Until it is installed and started, FlexCrew reports **VM offline** and blocks executable operations. The catalog, instruction-based workflows, mentions, diagnostics, and the artifact viewer work without it.

Bundled scripts require a verified native VM with guest command transport, workspace mounts, and the necessary dependencies. They never fall back to the host or Docker. Script network access requires explicit, one-time approval; passing diagnostics or enabling automatic shell approval does not grant it.

When the VM is unavailable, use instruction-based workflows with your agent’s permitted tools. Do not fabricate dependency results, add an unverified capability descriptor, or bypass the runtime checks. See [VM execution](vm_execution.md) and [detailed diagnostics](skill-diagnostics.md).

External CLI agents (such as Claude Code or Codex CLI) do not receive the text of a loaded skill. Use an API or Ollama model when you want to work with skills. Finance and DataHub do not gain general skill tools through the diagnostics screen.

## Review generated artifacts

Where the relevant tools and runtime are available, published skill-run outputs and files discovered under the workspace’s `outputs/` folder appear in the desktop artifact pane.

- Preview supported images, PDFs, and text files beside the conversation.
- Open Office documents with their desktop application or reveal a file in its folder.
- Treat **QA preview** files as supporting verification material, distinct from final deliverables.
- Check the actual content, formatting, and calculations before delivery. A successful command or dependency check alone is not output verification.

The artifact viewer can inspect existing files even when skill-script execution is unavailable. It does not author or render Office files by itself.

## Add your own workflow

Use your editor to create a `SKILL.md` file in either location. You can also run `/skillify <name>` to start a project skill, or, in the desktop app, open the command palette and choose **Record a skill…** to draft a personal one from something you do on screen.

| Scope | Location |
| --- | --- |
| Personal | `~/.flexcrew/skills/<name>/SKILL.md` (under `FLEXCREW_HOME` when overridden) |
| Project | `<project>/.flexcrew/skills/<name>/SKILL.md` |

This small, public example illustrates a custom instruction-only workflow; it is not the source of a bundled FlexCrew skill:

```markdown
---
name: team-brief
description: Turn supplied team notes into a weekly brief with decisions, blockers, and owners.
agents: [cowork, coding]
runtime: none
---

# Team brief

Use the notes supplied for this request. Separate confirmed decisions,
open questions, and follow-up actions. Keep unknown owners unspecified.
```

Keep the workflow focused. Name the expected inputs and output, include useful verification steps, and keep credentials and client data out of the instructions. Supporting files can live in `references/`, `tasks/`, or `assets/` and should have clear pointers from the main document. Optional scripts need appropriate dependency declarations and VM support.

Refresh the Skills screen after editing. Restart or reopen the relevant workspace to refresh the agent’s startup catalog if needed. General file tools intentionally cannot modify protected skill directories; edit your own package directly instead of trying to bypass those controls.

Skills with the same name resolve in this order, from lowest to highest precedence:

1. Built-in library.
2. Installed plugins.
3. Personal skills.
4. Project skills.

Project overrides let you adapt a workflow without modifying the bundled library. Agent declarations select discovery/script roles; tool permissions still determine access.

Hooks are separate: use a skill for reusable task guidance and a hook for checks at supported tool/edit lifecycle events. See [tools and hooks](tool_execution.md).

## Privacy and troubleshooting

Names, descriptions, readiness metadata, and original task deliverables can be displayed. Skill bodies and reference/source files are kept out of normal tool results and exports. The source of the built-in skills is public in the FlexCrew repository; these controls only limit what an agent repeats. Activated instructions still reach your configured model provider, so this is not a claim of offline-only processing or protection against the local machine’s owner. See [skill source confidentiality](skill-confidentiality.md).

| Symptom | What to check |
| --- | --- |
| Every skill says Chat agent | That is the selected diagnostic context. Choose **Code** or **Cowork** when the task needs their tools. |
| A skill is instruction-only | Check its bundled operations and the current role’s permissions; this can be normal. |
| The VM is offline | Read the runtime’s blocker, then install and start the native runtime. See [VM execution](vm_execution.md#build-and-install-the-native-runtime). |
| Creation works but rendering is blocked | Inspect dependencies for that individual operation, such as LibreOffice or a PDF rasterizer. |
| No skill appears after editing | Check the location/frontmatter, refresh Settings, and reopen the workspace. Verify precedence if another package has the same name. |
| A dependency check says Ready but a task fails | Read the operation error and validate its inputs. Diagnostics inspect declared dependencies, not complete runtime behavior. |
