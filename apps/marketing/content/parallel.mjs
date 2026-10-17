/** Product-grounded guide to parallel chats, worktrees and the model race; shared by Astro and the static generator. */
/** @type {import('../src/components/FeatureDirectory.js').Feature} */
export const parallelChats = {
  slug: 'parallel-chats',
  title: 'Parallel chats, worktrees & model race',
  category: 'Coding & creation',
  status: 'current',
  eyebrow: 'MORE THAN ONE THING AT A TIME.',
  headline: 'Start the next task while the first one is still running.',
  summary: 'A chat keeps working when you open another one. Each Code chat can have its own Git worktree and branch, you can give one task to several models at once and keep the best result, and the agent can start a task in a chat of its own.',
  intro: [
    'A long task used to mean waiting. In the FlexCrew desktop app a chat keeps working in the background when you open or start another one, so you can review one change while a second is being written and a third is running its tests.',
    'Working in parallel on one project only helps if the chats do not get in each other\'s way. A worktree per chat gives each Code chat its own copy of the project on its own branch, and the same mechanism is what makes a model race and a fork from an earlier turn possible.',
  ],
  highlights: [
    'Chats keep working in the background',
    'Dots for working, waiting for you and finished',
    'An inbox for chats that need you',
    'A Git worktree and branch per chat',
    'Race two to four models on one task',
    'Nested chats the agent starts for you',
    'A second chat beside the open one, or in its own window',
    'Chat list grouped by project folder',
  ],
  image: {
    id: 'overview',
    title: 'Several chats at work in one project',
    description: 'The chat list under the acme-shop project: one chat working in the background (green dot), one waiting for an approval (amber), one that finished while away (blue), and a fourth open. Each has a branch icon for its own worktree.',
  },
  sections: [
    {
      id: 'background',
      title: 'A chat keeps working when you leave it',
      paragraphs: [
        'Open another chat or start a new one while a task runs, and the task continues. In the chat list a green pulsing dot means a chat is working, an amber dot means it is waiting for you, and a blue dot means it finished while you were away. Open a working chat at any time and you see the turn it is in the middle of, then follow along.',
        'A background chat that needs an approval, has a question, or paused at a spending limit cannot continue without you. An inbox button with a count appears on the left rail and you get a notification. The inbox only lists those chats; you answer in the chat itself, with the same approval you would have seen there. Stop works per chat, and "Maximum running chats" in Settings (8 by default) limits how many work at once. A message sent over that limit waits in the queue and starts when a chat is done.',
      ],
    },
    {
      id: 'chat-list',
      title: 'Chats listed under the project they work in',
      paragraphs: [
        'The chat list groups chats under their folder (or Cowork project). Choose one folder to see only its chats, or "All folders" to see everything. The plus button starts a chat in the folder of the chat you are in. You can order the list by newest, by date or by name, and show archived chats.',
        'A branch icon marks a chat that works in its own worktree. A chat forked from the Timeline and a chat the agent started are listed under the chat they came from.',
      ],
    },
    {
      id: 'worktrees',
      title: 'A worktree per chat, so chats cannot overwrite each other',
      paragraphs: [
        'In a new Code chat, a Worktree switch appears beside the folder when the folder is a Git repository with at least one commit. Turn it on before the first message and the chat works in its own copy of the project, on its own branch. The agent\'s edits, the terminal and the file pane all use that copy, and your project folder stays as you left it.',
        'Files Git ignores, such as an .env file, are not in a fresh worktree. List the ones a worktree needs in a .worktreeinclude file and they are copied in when it is created.',
        'A worktree is removed when you archive its chat, or after 30 days without use. FlexCrew never deletes work silently: a worktree holding uncommitted changes or commits that are on no remote is kept until you confirm, and the confirmation lists exactly what would be lost.',
      ],
      image: {
        id: 'worktree',
        title: 'A new Code chat working in its own worktree',
        description: 'A new Code chat with the Worktree switch turned on, the message box showing the chat\'s own branch beside the project folder.',
      },
    },
    {
      id: 'race',
      title: 'Race models on a task',
      paragraphs: [
        'Not sure which model handles a task best? Press Race under the message box of a new Code chat (or choose "Race models on a task" in the command palette), tick two to four of the models you enabled in Settings, describe the task and start. FlexCrew opens one Code chat per model. Each works on the same task with its own model, in its own worktree and branch. Your default model does not change.',
        'The results list shows, for each model, whether it is working, waiting for you or finished, how many files and lines it changed, how long it worked and what it used. "Run tests in each" runs the project\'s tests in every finished candidate\'s worktree, so you compare results and not only diffs. Open a candidate to read its changes, then "Keep this one" keeps that chat and archives the others.',
        'Before you start, the dialog tells you the cost: the task runs once per model and is paid for once per model. Every run counts toward your spending limits.',
      ],
      example: 'Add rate limiting to the public API routes, with tests. Keep the existing middleware order.',
      image: {
        id: 'race',
        title: 'Race results, model by model',
        description: 'The race results for one task with three models: each card shows whether the model finished, how long it worked, the files and lines it changed, the tokens and cost used, with Open and Keep this one buttons.',
      },
    },
    {
      id: 'nested',
      title: 'Nested chats and suggested tasks',
      paragraphs: [
        'Ask the agent to "do that in its own chat" and it starts a nested chat: same kind, same project, with the task as its first message, and for Code work in its own worktree if it asks for one. You approve the title and the whole task first. The nested chat works in the background with its own approvals and spending limits and is listed under the chat that started it. When it finishes, its last reply is left for you in the starting chat; you choose whether to pass it on to the agent.',
        'When the agent notices work that does not belong in the current conversation, it can suggest it as a Suggested task card: start it in a new chat, do it here, or dismiss it. Nothing starts until you choose.',
      ],
    },
    {
      id: 'beside',
      title: 'Two chats side by side, or a chat in its own window',
      paragraphs: [
        'Right-click a chat and choose "Show beside this chat" to put a second chat next to the open one. Between two Code chats, or two Cowork chats, it is a real chat: messages, a box to write to it with files, Stop, and an Allow once / Deny card when it needs approval. Both can work at the same time.',
        '"Open in new window" gives a Code or Cowork chat a window of its own, useful on a second screen. The window is tied to that one chat, and "Open in app" hands it back.',
      ],
    },
    {
      id: 'fork',
      title: 'Timeline: fork from an earlier turn',
      paragraphs: [
        'The Timeline lists every message you sent with the files the agent changed while answering it, as a side-by-side diff. "Fork from here" opens a new chat that continues from the selected turn, with the conversation up to that point and its own worktree with the files as they were right after it. The chat you forked from is not changed, so you can try another direction without losing the first.',
        '"Restore files to here" puts the files later turns changed back as they were after the selected turn, and keeps a backup of everything it replaces.',
      ],
    },
  ],
  workflow: [
    'Open a Code chat in a Git project and turn on Worktree before the first message.',
    'Start the task, then open or start another chat while it runs.',
    'Watch the dots in the chat list and answer what lands in the inbox.',
    'For a task where the model matters, press Race and compare the candidates.',
    'Read each chat\'s Changes, keep what you want, and archive the rest.',
  ],
  notes: [
    'Part of the FlexCrew desktop app. Worktrees, the race and forking need a Git repository with at least one commit.',
    'A race is paid for once per model, and every chat counts toward your spending limits.',
    'A chat using a local command-line agent, a side chat and a scheduled run still work one at a time.',
  ],
  related: ['subagents', 'review-and-ship', 'code', 'permissions'],
};
