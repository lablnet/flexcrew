/** Guide to the terminal CLI. Checked against apps/cli/src/main.ts and packages/core/src/commands. */
import { repoUrl } from './project.mjs';

/** @type {import('../src/components/FeatureDirectory.js').Feature} */
export const cli = {
  slug: 'terminal',
  title: 'Terminal CLI',
  category: 'Ways to work',
  status: 'current',
  eyebrow: 'THE SAME AGENT, WITHOUT LEAVING YOUR SHELL.',
  headline: 'The FlexCrew agent in your terminal, and in your scripts.',
  summary: 'A full-screen terminal app for coding with any model, plus a one-shot mode with JSON output for scripts and CI. It runs the same agent core, tools and sessions as the desktop app.',
  intro: [
    'Run flexcrew in a project folder and you get a full-screen chat with the agent: it reads and edits files, runs commands, asks before it acts and plans before it codes. You choose the model, from a cloud provider to a local one through Ollama.',
    'The same command also works without a screen. Give it one prompt and it prints the answer and exits, so it fits in a script, a Git hook or a CI job.',
  ],
  highlights: [
    'Full-screen terminal app',
    'One-shot mode with JSON output',
    'Any model, cloud or local',
    'Git worktree and cost limit per session',
    'Slash commands for plan, review and rewind',
    'Connectors and MCP servers from the shell',
  ],
  image: {
    id: 'overview',
    title: 'The FlexCrew terminal app',
    description: 'The FlexCrew CLI answering a question about a project, with the branch, model and context usage in the status bar.',
  },
  sections: [
    {
      id: 'interactive',
      title: 'A full-screen chat for real work',
      paragraphs: [
        'The status bar shows the Git branch, the project, the model and how much of the context window is used. Scroll back through the conversation, write prompts over several lines, and press Esc to interrupt the agent.',
        'When the agent wants to run a command or change a file, it asks: once, always, or no. Plans can be approved, commented on or turned down before any code is written, and the agent can ask you a question when the request is unclear.',
      ],
    },
    {
      id: 'commands',
      title: 'Slash commands for the everyday steps',
      paragraphs: [
        'Type /help for the full list. /plan drafts a plan for you to review, /code-review looks for bugs in the changes or in a pull request, /rewind takes back edits and the conversation to an earlier checkpoint, and /compact shortens a long conversation to free up context.',
        'Mention @file.ts in a prompt to attach that file, or use /load to keep a file attached for the whole session.',
      ],
      example: '/code-review 42',
    },
    {
      id: 'scripts',
      title: 'One prompt, one answer, for scripts and CI',
      paragraphs: [
        'With -p the CLI answers one prompt, prints the result and exits. Add --output-format json to get the answer, the model and the session name as JSON, and --attach to hand it files. A failed run exits with an error code, so your script can stop there.',
        'Pipe text in and it is added to your prompt, so a log, a diff or a file can go straight to the agent. Or use --headless for a plain conversation without the full-screen view.',
      ],
      example: 'cat notes.txt | flexcrew -p "Summarize the action items" --output-format json',
      image: {
        id: 'terminal',
        title: 'The same agent, from a script',
        description: 'A one-shot FlexCrew prompt in a shell, answered as JSON with the content, model and session.',
      },
    },
    {
      id: 'limits',
      title: 'Set the limits before it starts',
      paragraphs: [
        'Give a session its own Git worktree with -w, cap the steps the agent may take with --max-turns, and choose which tools it may use with --allowed-tools and --disallowed-tools.',
        '--auto-approve-edits lets file edits through without asking, and --yes approves everything. Keep --yes for places where a mistake costs nothing, such as a throw-away container.',
        'With --max-budget-usd, FlexCrew takes no new prompts in that session once its estimated cost reaches the limit. An answer that is already running is finished first.',
      ],
      example: 'flexcrew -w fix-login --max-budget-usd 2 --max-turns 30',
    },
    {
      id: 'sessions',
      title: 'Pick up where you left off',
      paragraphs: [
        'Continue the last session with -c, name one with -n and return to it with -r. Sessions are kept in a local database for each project, the same one the desktop app uses.',
      ],
      example: 'flexcrew -r checkout-refactor',
    },
    {
      id: 'setup',
      title: 'Connect your tools and check your setup',
      paragraphs: [
        'flexcrew connector adds, lists, tests and removes connectors and MCP servers. flexcrew doctor checks the installation and configuration, and flexcrew auth status shows which model keys it can find.',
        'There is no installer yet, so you build the CLI from source: clone the repository, run pnpm install and pnpm build, set your model and key in a .env file, then run pnpm start.',
      ],
      link: { label: 'Setup steps on GitHub', href: `${repoUrl}#quick-start` },
    },
  ],
  workflow: [
    'Build FlexCrew from source and set your model and its key.',
    'Open the CLI in your project and describe the task.',
    'Approve, comment on or turn down the plan and the actions it asks about.',
    'Review the changes with /code-review, or go back with /rewind.',
    'Move the prompts you repeat into scripts with -p.',
  ],
  notes: [
    'The CLI has the coding and Cowork modes. Design, Diagram, Finance, voice calls and parallel chats side by side are in the desktop app.',
    'The cost limit is based on an estimate, because prices differ between providers.',
    'Commands on this page use the name flexcrew. When you run from source, pnpm start opens the same app.',
  ],
  related: ['models', 'sessions', 'permissions', 'build'],
};
