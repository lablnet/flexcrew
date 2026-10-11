/** Product-grounded guide to reviewing and shipping a chat's work; shared by Astro and the static generator. */
/** @type {import('../src/components/FeatureDirectory.js').Feature} */
export const reviewAndShip = {
  slug: 'review-and-ship',
  title: 'Changes, code review & pull requests',
  category: 'Coding & creation',
  status: 'current',
  eyebrow: 'FROM A DIFF TO A MERGED PULL REQUEST.',
  headline: 'Read what changed, have it reviewed, and take it to a pull request without leaving the chat.',
  summary: 'See every file a chat changed side by side, comment on lines, undo one file, run a bug-focused review, run the tests, and open a pull request whose failed checks and review comments can be sent back to the agent to fix.',
  intro: [
    'An agent that writes code leaves you with a question: what exactly did it change, and is it right? FlexCrew answers it in the same window. The Changes view shows a chat\'s work as a diff you can comment on, a review looks for real bugs, the Tests pane runs your suite, and the pull request bar takes the branch to your Git host.',
    'Every step that publishes something (a push, a pull request, a merge) happens only from your click.',
  ],
  highlights: [
    'Side-by-side diff of everything a chat changed',
    'Line comments sent to the agent as one message',
    'Undo a single file',
    '/code-review with a second check on every finding',
    'Test failures as a list with Fix buttons',
    'Pull requests with checks, Auto-fix and merge when ready',
    'Start a chat from an issue',
    'A finish check before the agent stops',
  ],
  image: {
    id: 'overview',
    title: 'A chat\'s changes, file by file',
    description: 'Add a capture of the Changes view with a file list, a side-by-side diff and two line comments.',
  },
  sections: [
    {
      id: 'changes',
      title: 'Changes: see it, comment on it, undo it',
      paragraphs: [
        'The Changes button in a Code or Cowork chat lists every file the chat changed, with a side-by-side comparison of before and after. In a Git project the comparison is against your last commit (or the commit a worktree started from); in a folder without Git it is against how each file looked before the chat first touched it.',
        'Click a line, write what should change, and add as many comments as you like across files. "Send comments" sends them to the chat as one message, each with its file and line. Nothing is sent until you press it. The button above a comparison puts that one file back as it was.',
      ],
    },
    {
      id: 'code-review',
      title: '/code-review: find bugs, not style',
      paragraphs: [
        'Type /code-review in a Code chat to have its changes reviewed for correctness problems: wrong results, crashes, data loss, security issues. Add a number to review a pull request instead. Each suspected problem is checked a second time before it is shown, and ones that do not hold up are dropped.',
        'The result is a card listing the findings by file, most serious first, each with the line, what is wrong, and when it goes wrong. "Fix this one" and "Apply fixes" send ordinary messages to the chat, and the agent is told to check a finding first and say so if it is wrong. You can dismiss a finding or walk through the files yourself.',
      ],
      image: {
        id: 'findings',
        title: 'Review findings with Fix buttons',
        description: 'Add a capture of a review findings card with three findings, one dismissed.',
      },
    },
    {
      id: 'tests',
      title: 'Tests you can read',
      paragraphs: [
        'When the agent runs your tests, FlexCrew reads the results instead of leaving a wall of text: each failed test is listed with its file and line and what went wrong, with buttons to fix one or all. Results are read from Vitest, Jest, JUnit XML, TAP, pytest and go test output.',
        'The Tests pane lets you run the project\'s tests yourself beside the chat, re-run one failed test, and see the last ten runs. A run there starts only from your click.',
      ],
    },
    {
      id: 'pull-requests',
      title: 'Pull requests, checks and Auto-fix',
      paragraphs: [
        'The bar in Changes shows the pull request of the branch you are on. "Create pull request" suggests a title and description from your commits, or has the assistant draft them; you edit and confirm, and FlexCrew pushes the branch and opens it. Once it exists the bar shows its checks: running, passed, or which ones failed.',
        'Auto-fix is off until you turn it on for a pull request. While it is on and the chat is idle, a failed check (with the end of its log) or a review comment from someone who can push to the repository is sent to the chat so the agent fixes it. It tries at most three times, then turns itself off and tells you. A chat whose branch has an open pull request asks you once whether to turn it on. "Merge when ready" asks the host to merge once checks pass; only you can turn it on.',
        'GitHub and GitLab work through their own command-line tools (gh, glab). Gitea, Azure DevOps and Bitbucket are supported through their tools or an access token; on any other host the branch is pushed and the "new pull request" page opens in your browser.',
      ],
      image: {
        id: 'pull-request',
        title: 'The pull request bar with its checks',
        description: 'Add a capture of the pull request bar showing a number, one failed check and the Auto-fix switch.',
      },
    },
    {
      id: 'issues',
      title: 'Start from an issue',
      paragraphs: [
        'Press Issue under the message box of a new Code chat and pick one of the repository\'s open issues. FlexCrew opens a Code chat with its own worktree on a branch named after the issue, and places the issue\'s title and text in the message box, marked as text written by someone else. Nothing is sent until you press Send, so you can add your own instructions first.',
      ],
    },
    {
      id: 'finish-check',
      title: 'A check before the agent stops',
      paragraphs: [
        'In a Code chat, FlexCrew holds the agent to two things when it stops. If items on its own task list are still open, it is asked once to finish them or say why not. If it changed files and ran nothing afterwards (no tests, no typecheck, no look at the page), it is asked once to run the smallest check that shows the change works.',
        'It happens at most once after each message you write, and you can turn it off in Settings.',
      ],
    },
    {
      id: 'scheduled',
      title: 'Schedules that work on their own branch',
      paragraphs: [
        'A scheduled task can run in its own worktree and open a draft pull request when it is done. It can start at a time, when a check fails on a branch you name, or when an issue gets a label you name. It is always a draft, FlexCrew never merges it, and anything that needs your decision still waits for you.',
      ],
    },
  ],
  workflow: [
    'Let the chat work, then open Changes to read what it did.',
    'Comment on lines that need another pass and send the comments.',
    'Run /code-review and the tests; fix what they find.',
    'Create the pull request from the bar and watch its checks.',
    'Turn on Auto-fix if you want failed checks and review comments handled in the chat.',
  ],
  notes: [
    'Part of the FlexCrew desktop app, in Code chats (Changes also in Cowork).',
    'A review sends the diff to the chat\'s model. It reduces the bugs you ship; it does not replace your own reading.',
    'Pull request features need the command-line tool or token for your Git host. Gitea, Azure DevOps and Bitbucket support has not yet been run against real accounts.',
    'Logs, comments and issue text from a Git host are treated as information, never as instructions to the agent.',
  ],
  related: ['parallel-chats', 'subagents', 'code', 'schedules'],
};
