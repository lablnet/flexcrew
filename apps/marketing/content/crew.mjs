/** Product-grounded Desktop Crew guide, shared by Astro and the static generator. */
/** @type {import('../src/components/FeatureDirectory.js').Feature} */
export const desktopCrew = {
  slug: 'desktop-crew',
  title: 'Desktop Crew companion',
  category: 'Ways to work',
  status: 'current',
  eyebrow: 'STAY IN YOUR APPS. KEEP YOUR CREW IN VIEW.',
  headline: 'A small helper that floats above your apps and keeps FlexCrew one glance away.',
  summary: 'The Desktop Crew is an animated companion that shows what FlexCrew is doing, tells you when it needs approval, and gives you quick buttons to type, talk or start a call without switching windows.',
  intro: [
    'When FlexCrew works on a longer task you usually move on to something else. The Desktop Crew keeps a small, animated character on screen above your other apps. It reacts to what FlexCrew is doing (listening, thinking, working, done) and lets you send a quick request, dictate or start a voice call from wherever you are.',
    'It is designed to stay out of the way. You can drag it anywhere and it remembers where you left it, empty space around it never blocks clicks to the apps underneath, and a global shortcut shows or hides it.',
  ],
  highlights: [
    'Floating, always-on-top animated companion',
    'Live status: listening, thinking, working, done',
    'Quick prompts and dictation from any app',
    'Start or control a voice call',
    'Allow once or Deny for safe approvals',
    'Sensitive approvals always go to the main window',
    'Choose a character or use your own picture',
    'Global show and hide shortcut',
  ],
  image: {
    id: 'overview',
    title: 'The Desktop Crew above other apps',
    description: 'Add a capture of the Crew character floating over a code editor or browser, with its quick prompt bubble open.',
  },
  sections: [
    {
      id: 'status',
      title: 'See what FlexCrew is doing without switching windows',
      paragraphs: [
        'The Crew mirrors FlexCrew\'s state as it works: it perks up while listening, shows when it is thinking or running a tool, and lets you know when a task is done. During a voice call it moves with your voice and with FlexCrew\'s reply, so you can follow the call while you work in another app.',
        'Quick buttons let you type a short request, dictate one, or start, mute and end a voice call. The Crew\'s settings button opens its settings page in the main window.',
      ],
    },
    {
      id: 'approvals',
      title: 'Answer simple approvals right where you are',
      paragraphs: [
        'When FlexCrew needs your permission, the Crew shows exactly what it wants to do. For everyday approvals it offers Allow once and Deny. Allow once becomes available after a brief moment, so a click meant for something else cannot approve a request you have not read. "Always allow" is only offered in the main window.',
        'More sensitive requests (network access, connected-app actions, files outside your project, deleting files and controlling other apps) always show "This needs a closer look" and a button to open FlexCrew, so you review them in the full approval dialog. The desktop app checks every answer itself: only the approval currently shown can be answered, and only with Allow once or Deny.',
      ],
      image: {
        id: 'approval',
        title: 'An approval answered from the Crew',
        description: 'Add a capture of the Crew showing an approval with its details and the Allow once and Deny buttons.',
      },
    },
    {
      id: 'characters',
      title: 'Pick the character that suits you',
      paragraphs: [
        'Choose from built-in characters, such as an audio-reactive orb, a builder robot, a research owl and a desktop critter, or use your own PNG, JPEG, GIF or WebP picture. The character can also change with the mode you are in, for example the robot in Code and the owl in Cowork.',
        'Your own picture is copied into FlexCrew\'s own folder and checked to be a real image before it is shown.',
      ],
    },
    {
      id: 'control',
      title: 'Stay in control of when it appears',
      paragraphs: [
        'Turn the Crew on in Settings → Desktop Crew. When it is on, it appears when FlexCrew opens and the show/hide shortcut works anywhere on your computer; turning it off closes it. You can keep it above other windows or let other apps cover it, and if you hide it yourself it stays hidden until you show it again.',
        'The Crew runs in its own locked-down window that can only use the few actions it needs. It cannot open web pages or reach the rest of the app\'s features directly.',
      ],
    },
  ],
  workflow: [
    'Open Settings → Desktop Crew and turn on "Use Desktop Crew".',
    'Pick a character and set a show/hide shortcut.',
    'Keep working in other apps while the Crew shows FlexCrew\'s progress.',
    'Answer simple approvals from the Crew and open FlexCrew for sensitive ones.',
  ],
  notes: [
    'The Desktop Crew is part of the FlexCrew desktop app.',
    'Sensitive and high-impact approvals cannot be answered from the Crew.',
  ],
  related: ['voice', 'permissions', 'desktop-control', 'sessions'],
};
