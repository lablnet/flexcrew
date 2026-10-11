/** Product-grounded guide to the Code workspace; shared by Astro and the static generator. */
/** @type {import('../src/components/FeatureDirectory.js').Feature} */
export const codeWorkspace = {
  slug: 'code',
  title: 'Code workspace',
  category: 'Coding & creation',
  status: 'current',
  eyebrow: 'THE CHAT, AND EVERYTHING AROUND IT.',
  headline: 'A terminal, your files, the browser and the plan, right beside the conversation.',
  summary: 'The desktop Code workspace puts a real terminal, an editable file viewer, a dev-server preview and dockable panes next to the chat. Change course while the agent works, and work in a folder on another machine over SSH or WSL.',
  intro: [
    'A coding conversation is rarely only a conversation. You want to run the command the agent suggested, open the file it changed, look at the page, and check the plan. The Code workspace keeps those within reach of the chat instead of in other apps.',
    'It uses the same agent, tools and permissions as the rest of FlexCrew. What it adds is the room to see and steer the work.',
  ],
  highlights: [
    'A real terminal per chat, with Run on command blocks',
    'Panes docked beside the chat or popped out into windows',
    'Edit files with auto-save and conflict protection',
    'Dev-server preview the agent can check',
    'Add a message to the running turn',
    'Screenshots straight into a message',
    'Chats on remote machines over SSH or WSL',
    'Links that open FlexCrew at a chat or a prompt',
  ],
  image: {
    id: 'overview',
    title: 'A Code chat with its panes',
    description: 'Add a capture of a Code chat with the terminal docked beside it and Changes in a second tab.',
  },
  sections: [
    {
      id: 'terminal',
      title: 'A real terminal, and Run on commands',
      paragraphs: [
        'Every code block in a reply has Copy, and a block holding one shell command also has Run. In a Code chat, Run types the command into a real terminal at the bottom of the chat: your own login shell in the chat\'s folder, with your prompt, colours, tab completion and Ctrl+C. Each chat can have up to four terminal tabs.',
        'A command runs only when you click Run or type it. The agent cannot start commands in your terminal or type into it; it can read the recent output when you say "look at the error in my terminal". In Cowork chats, Run executes in the VM.',
      ],
    },
    {
      id: 'panes',
      title: 'Panes beside the chat',
      paragraphs: [
        'Changes, Timeline, the terminal, the file viewer, the browser, the plan, background tasks, test results, specialists and a second chat can each be docked in a panel on the right of the chat. Several panes become tabs; drag a tab to an edge to put two side by side, and drag the line between them to resize. Each chat remembers its own arrangement.',
        'Most panes can also be popped out into a window of their own and docked back. A docked terminal keeps its tabs and running commands, and the browser keeps its page and sign-ins.',
      ],
      image: {
        id: 'panes',
        title: 'Panes arranged beside the chat',
        description: 'Add a capture of the dock with the file viewer above the terminal, next to an active chat.',
      },
    },
    {
      id: 'files',
      title: 'Open and edit files',
      paragraphs: [
        'Clicking a file name in a diff opens the file on a page of its own, or as a tab in the dock. You can edit it there. Auto-save writes changes a moment after you stop typing; turn it off for explicit Save and Cancel.',
        'If the file changed on disk while you had it open, because the agent or another program edited it, your save is not written. You choose between your version and the one on disk. Settings files, ignored files, files outside the chat\'s folder and very large files open view-only, with the reason shown.',
      ],
    },
    {
      id: 'preview',
      title: 'Dev-server preview',
      paragraphs: [
        'Describe how your project\'s dev server starts in .flexcrew/launch.json and the agent can start it, look at the page and check its own changes. You approve the exact command before a server starts. While one is running, the agent is reminded to reload the page, check its console and network for errors, and take a screenshot after it edits files.',
        'Two chats running the same project in two worktrees each get their own port.',
      ],
    },
    {
      id: 'steering',
      title: 'Change course without stopping the agent',
      paragraphs: [
        'A message you send while the agent is working waits in a queue above the message box. "Add to this turn" hands it to the agent while it works: the agent reads it at its next step and adjusts, without starting over. "Send now" stops the current reply and sends the message next, for when the agent is going the wrong way.',
        'After each answer FlexCrew can also suggest your next message as grey text in the empty box; Tab puts it in the box, and it is never sent for you.',
      ],
    },
    {
      id: 'screenshots',
      title: 'Screenshots and links',
      paragraphs: [
        'Attach a picture of your screen to a message without leaving FlexCrew: choose "Take a screenshot" in any message box, or press the screenshot shortcut anywhere on your computer and drag over an area. The picture is attached, not sent, until you send the message.',
        'A flexcrew:// link can open the app at a chat or start a new Code chat with a prompt typed into the box. Nothing is sent for you, and a folder is always confirmed first.',
      ],
    },
    {
      id: 'remote',
      title: 'Work on another machine',
      paragraphs: [
        'Save a machine you reach over SSH, or a WSL distribution, and start a Code chat in a folder there. The agent\'s file tools, commands and Git run on that machine, and so do Changes, the file viewer, worktrees, the preview, pull requests, issues, the Tests pane, the timeline and the model race. The chat\'s own history stays on your computer.',
        'FlexCrew uses your system\'s ssh, so keys, the SSH agent, your ssh config and jump hosts work as usual. A password is stored only if you choose to save one, in the operating system\'s keyring.',
      ],
      image: {
        id: 'remote',
        title: 'A chat working on a remote machine',
        description: 'Add a capture of the Remote machines dialog with one SSH host and one WSL distribution (demo names only).',
      },
    },
  ],
  workflow: [
    'Open a Code chat in your project folder.',
    'Dock the panes you want beside it: terminal, files, Changes.',
    'Ask for a change and follow it; add a detail with "Add to this turn" if you need to.',
    'Run suggested commands with Run, and open changed files to read or edit them.',
    'Start the dev server and let the agent check the page after its edits.',
  ],
  notes: [
    'Part of the FlexCrew desktop app. Docking is offered in Code and Cowork chats.',
    'Remote machine support was tested against a stand-in for ssh, not yet against a wide range of real servers; Windows was not run.',
    'Screenshots always show the computer FlexCrew runs on, also in a chat that works on a remote machine.',
  ],
  related: ['parallel-chats', 'review-and-ship', 'subagents', 'permissions'],
};
