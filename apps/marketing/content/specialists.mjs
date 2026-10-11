/** Product-grounded guide to specialists and background work; shared by Astro and the static generator. */
/** @type {import('../src/components/FeatureDirectory.js').Feature} */
export const specialists = {
  slug: 'subagents',
  title: 'Specialists & background work',
  category: 'Automation & extensions',
  status: 'current',
  eyebrow: 'ONE TASK, SEVERAL PAIRS OF HANDS.',
  headline: 'Parts of a task done at the same time, and work that carries on without you.',
  summary: 'For a broad request the agent hands each part to a specialist with its own context, up to four at once. Specialists and long commands can run in the background, and the agent picks the work up again by itself when they finish.',
  intro: [
    'Some requests are really several tasks: review the backend and the web app, compare an old version with a new one, find every place a setting is read. In Code and Cowork chats the agent can hand each part to a specialist. Each is a separate agent with its own context. It does its part and reports back, and the agent you are talking to reads every report and writes the answer.',
    'The same idea covers time as well as breadth. A slow build, a full test run or a deploy that is still rolling out no longer holds the conversation. The work moves to the background and the agent is told when it ends.',
  ],
  highlights: [
    'Up to 4 specialists at once, with live cards',
    'A Specialists pane showing every step',
    'Background specialists that report when done',
    'A second specialist can check a report',
    'A worktree per specialist that changes code',
    'Your own specialists in a Markdown file',
    'Long commands keep running in the background',
    'Wake-ups and watches for things that are not ready yet',
  ],
  image: {
    id: 'overview',
    title: 'Specialists at work on parts of a task',
    description: 'Add a capture of a chat with three specialist cards and the Specialists pane open beside it.',
  },
  sections: [
    {
      id: 'parallel',
      title: 'See each specialist work',
      paragraphs: [
        'Each handoff appears in the conversation as a card with the specialist\'s role, the name of its part and what it is doing right now. Click a card to open Specialists beside the chat: the task it was given, every step as it happens, the text it is writing, and its final report.',
        'Up to four specialists of one chat work at the same time; more wait for a free slot. The built-in roles are explore (find and read code), review (a read-only audit), research (web), test-runner, and coding and cowork for parts that change things. A specialist cannot start specialists of its own. Approvals, Stop and your spending limits apply to specialists exactly as they do to the chat.',
      ],
      example: 'Use specialists to review the backend and the web app for places where we trust user input.',
    },
    {
      id: 'verify',
      title: 'A second opinion on a report',
      paragraphs: [
        'For work where a wrong claim is costly, such as an audit or a bug hunt, the agent can ask for a checked report. A second specialist, which saw nothing of the first one\'s work, opens the files and marks each claim as confirmed, not confirmed, or not checkable. Both come back to the agent, which tells you what held up.',
        'It costs a second specialist, so the agent uses it when you ask it to double-check or when the stakes call for it.',
      ],
    },
    {
      id: 'background',
      title: 'Specialists in the background',
      paragraphs: [
        'The agent can start a specialist and not wait for it. Its turn ends, you can keep writing, and the specialist\'s card stays live. When it reports, FlexCrew tells the agent by itself: a line "Background work finished" appears in the chat and the agent answers with the result.',
        'The agent can ask a specialist that has reported a follow-up question, and the specialist remembers what it read. A background specialist is stopped from the Specialists pane. After you press Stop on a turn, nothing starts by itself until you write again, and FlexCrew starts at most five such turns in a row.',
      ],
    },
    {
      id: 'worktrees',
      title: 'Several specialists changing code at once',
      paragraphs: [
        'When several specialists change code, the agent can give each one its own Git worktree and branch. When a specialist finishes, what it changed is committed on its branch and the agent is told the branch and the files.',
        'Nothing is merged for you. The agent reviews each branch and merges the ones it accepts with an ordinary git merge, which asks for your approval like any other command. Until then your folder and branch are exactly as they were.',
      ],
      image: {
        id: 'specialist-pane',
        title: 'A specialist\'s steps and report',
        description: 'Add a capture of the Specialists pane showing the task, the steps taken and the final report.',
      },
    },
    {
      id: 'custom',
      title: 'Your own specialists',
      paragraphs: [
        'Define a specialist in a Markdown file and the agent can start it by name: .flexcrew/agents/<name>.md in a project (commit it to share it with your team), or in your home folder for all your projects. The file names the built-in role it starts from, optionally a shorter list of tools and a model, and adds your instructions. A definition can only take tools away from its role, never add any.',
        'A separate setting names a faster model for the specialists that only find and read, while the chat keeps its own model for the answer.',
      ],
    },
    {
      id: 'long-commands',
      title: 'Long commands keep running',
      paragraphs: [
        'In a Code chat the agent can start an install, a build or a full test run in the background on purpose. A command that is still running when its time limit passes is not stopped either: it moves to the background and the agent is told what it printed so far. When the command ends, the agent continues by itself with the end of its output.',
        'Background commands are listed in the Tasks pane, where you can read their output and stop them.',
      ],
    },
    {
      id: 'wake-ups',
      title: 'Come back to something later',
      paragraphs: [
        'Some things are not ready when the agent looks: a deploy still rolling out, a CI run, a server that is still starting. The agent can set a wake-up between 1 and 60 minutes ahead with a note to itself. Its turn ends, a notice under the chat\'s header says when it will continue, and Cancel drops it.',
        'For a command in the background, the agent can also ask to be told when it prints a certain text, such as "ready on port 3000". Closing FlexCrew does not lose a wake-up or a finished result; they are delivered when you open the chat again.',
      ],
    },
  ],
  workflow: [
    'Ask for a broad task in a Code or Cowork chat, and say "use specialists" if you want to be explicit.',
    'Follow the cards, or open the Specialists pane to watch one closely.',
    'Keep writing while background specialists and commands work.',
    'Read the agent\'s answer, and ask it to double-check claims that matter.',
    'Review and merge the branches that coding specialists left.',
  ],
  notes: [
    'Specialists are available in Code and Cowork chats in the desktop app.',
    'A specialist\'s report is evidence for the agent to weigh, not proof that the task is done.',
    'Worktrees for specialists need a Git repository with at least one commit.',
    'Background commands apply to commands on your computer; in the Cowork VM a command is still stopped at its time limit.',
  ],
  related: ['parallel-chats', 'review-and-ship', 'permissions', 'code'],
};
