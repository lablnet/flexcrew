/** Skills marketing and walkthrough content shared by Astro and the static page generator. */
/** @type {import('../src/components/FeatureDirectory.js').Feature} */
export const skills = {
  slug: 'skills',
  title: 'Agent skills & reusable workflows',
  category: 'Automation & extensions',
  status: 'current',
  eyebrow: 'LESS REPEATING YOURSELF. MORE GETTING IT DONE.',
  headline: 'Give your crew a playbook for the work that matters.',
  summary: 'Explore 100+ built-in skills for research, code, documents, data, and reusable templates. Choose one with @, add your own workflows, and see what your agent is ready to use.',
  highlights: ['100+ built-in skills', '@ mentions in desktop chat', 'Custom SKILL.md workflows', 'Agent-aware diagnostics', 'Artifact previews'],
  intro: [
    'A useful workflow deserves more than a prompt you have to write again. FlexCrew skills bring focused instructions, reference material, and optional scripts into the conversation when a task needs them. Your crew can follow a repeatable process while you stay focused on the outcome.',
    'The built-in library covers document and spreadsheet workflows, presentations, PDFs, research, data analysis and data science, software engineering, and reusable business templates. Start with a relevant skill or bring the way your team already works into a custom one.',
  ],
  image: { id: 'overview', title: 'Find the right skill for your task', description: 'Add a desktop capture of the @ skill picker with public skill names and descriptions. Keep private instructions and customer data out of the capture.' },
  sections: [
    {
      id: 'library', title: 'A library that goes beyond coding',
      paragraphs: [
        'Ask for help planning an analysis, reviewing code, preparing a research brief, or working toward a document deliverable. Skills give the agent a focused process for the task rather than a larger collection of unrelated instructions.',
        'Examples include data-analysis for descriptive summaries and charts, data-science for experiments and modeling workflows, code-review for engineering feedback, and docx, xlsx, pptx, and pdf for format-specific work. Template skills cover briefs, invoices, project trackers, budgets, and other recurring deliverables. These are workflow instructions and starters; file creation and rendering depend on the tools and runtime available to your agent.',
      ],
    },
    {
      id: 'getting-started', title: 'Choose a skill without leaving the conversation',
      paragraphs: [
        'In a supported desktop chat, type @ and search by skill name or task. Select the skill, describe the result you want, and include the source material and constraints. You can also describe the task naturally: the agent can discover relevant skills as it works.',
        'Skill activity appears as a short receipt such as “Reading data-analysis skill”. The agent uses the instructions internally and explains the work and results in ordinary language. Names and descriptions help you choose; the conversation does not need a dump of implementation instructions.',
      ],
      example: '@data-analysis Review this CSV for missing values and unusual trends. Explain what you can establish from the data before suggesting charts.',
      image: { id: 'skill-workflow', title: 'From a mention to a focused workflow', description: 'Add a capture showing an @ mention, a Reading skill activity receipt, and the resulting explanation. Do not show the private skill body.' },
    },
    {
      id: 'diagnostics', title: 'Know what is ready before you run it',
      paragraphs: [
        'Open Settings → Skills to search the installed catalog and inspect a skill. “Checking for” identifies the current agent role; “Supported agents” shows the roles declared by that skill. Available tools and permissions still determine what the agent can actually do.',
        'Reports distinguish Ready, Partly ready, Instructions only, Not checked, and Blocked. For executable operations, Run checks can inspect interpreters and declared dependencies in a configured native VM. A missing runtime or package remains a visible blocker. Ready means the declared checks passed, not that a script was executed or that its output was verified.',
      ],
      image: { id: 'diagnostics', title: 'Readiness, with the reason attached', description: 'Add a Settings → Skills capture with the current agent, supported agents, per-operation dependency checks, and a readable blocker or successful check timestamp.' },
    },
    {
      id: 'artifacts', title: 'Keep the resulting files close to the work',
      paragraphs: [
        'The desktop artifact pane brings discovered deliverables and published skill-run outputs alongside the conversation. Preview supported images, PDFs, and text files, or open Office files with their desktop application. You can also reveal a file in its folder.',
        'QA previews are labeled separately from final deliverables. Inspect the actual file before sharing it: a completed command, an artifact listing, or a passing dependency check is not a substitute for reviewing the result.',
      ],
      image: { id: 'artifacts', title: 'Review the deliverable beside the conversation', description: 'Add a capture of the artifact pane with a sample PDF or image preview and a clearly labeled QA preview. Use demo files without private data.' },
    },
    {
      id: 'custom-workflows', title: 'Bring your own way of working',
      paragraphs: [
        'Create a custom SKILL.md workflow for your project or your personal library. Package a focused description, instructions, and any supporting references so a recurring task starts with the context it needs. Project skills can override a matching built-in workflow without changing the shared library.',
        'Skills can come from the built-in library, installed plugins, your personal skill folder, or the active project. Hooks remain a separate extension mechanism for checks around tool or edit events. Use a skill to guide a task and a hook when a supported lifecycle event should trigger a check.',
      ],
    },
    {
      id: 'runtime', title: 'Instructions today. Script execution when the runtime is ready.',
      paragraphs: [
        'The skills catalog, on-demand instructions, mentions, diagnostics interface, and artifact viewer are implemented. Completing the bundled native VM runtime is separate follow-up work: macOS, Windows and Linux runtimes can be built and installed locally, but signed release downloads are not published yet. A stock installation can therefore show VM Offline or Blocked for script-based operations.',
        'Bundled scripts require a verified native VM with workspace mounts and the necessary dependencies. They do not fall back to your host or Docker. Network access for a skill script requires explicit approval. You can still use instruction-based workflows with your agent’s permitted tools while VM-backed execution is unavailable.',
        'Dedicated Finance and DataHub modes keep their narrower tool boundaries. External CLI agents cannot load private skill instructions when there is no private content transport. Check the selected agent and its diagnostics rather than assuming every skill runs in every mode.',
      ],
    },
  ],
  workflow: [
    'Describe the outcome and provide the source material.',
    'Type @ in a supported desktop chat to choose a skill, or ask the agent to find one.',
    'Check Settings → Skills when permissions, dependencies, or runtime availability matter.',
    'Follow the agent’s work and inspect any available artifacts before sharing the result.',
  ],
  notes: [
    'The generated FlexCrew guide is loaded automatically for general agent roles. It is separate from the installed skill catalog.',
    'Skill source stays out of ordinary tool receipts and exports. Activated instructions are still sent to your configured model provider; this is not a promise that all processing is offline.',
    'Native VM completion and end-to-end script execution are separate from the shipped skills foundation. No VM setup or dependency installation is performed by opening the catalog.',
  ],
  related: ['cowork', 'subagents', 'virtual-machines'],
};
