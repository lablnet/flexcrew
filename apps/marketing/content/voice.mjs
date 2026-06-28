/** Product-grounded Voice guide (dictation, voice calls, Read aloud, offline voice), shared by Astro and the static generator. */
/** @type {import('../src/components/FeatureDirectory.js').Feature} */
export const voice = {
  slug: 'voice',
  title: 'Voice, calls & Read aloud',
  category: 'Ways to work',
  status: 'current',
  eyebrow: 'TALK INSTEAD OF TYPING. KEEP YOUR MODEL.',
  headline: 'Talk to your crew: dictate, have a voice call, or have replies read aloud.',
  summary: 'Dictate into any message box, hold a spoken conversation with the model you already chose (or a live OpenAI or Gemini voice), share your screen or camera, and have any reply read aloud. Offline speech is optional and stays on your computer.',
  intro: [
    'Voice in the FlexCrew desktop app works three ways. Dictation types what you say into the message box you are using, so you can check it before sending. A voice call is a spoken conversation: FlexCrew listens, answers out loud, and can still do real work in your workspace, asking for approval exactly as it does in text. Read aloud speaks any agent reply in the voice you picked.',
    'Starting a call never changes your chat model. With Claude, Ollama or another model, FlexCrew turns your speech into text, sends it to that model as a normal turn, and speaks the reply sentence by sentence. With an OpenAI or Google key you can also use a live voice that hears and answers in one stream and can be interrupted mid-sentence. If a voice service you picked is not set up, FlexCrew tells you instead of quietly using another provider.',
  ],
  highlights: [
    'Dictation in every message box with hold-to-talk',
    'Voice calls with your own chat model',
    'Live OpenAI Realtime and Gemini Live voice',
    'Screen and camera sharing during calls',
    'Interrupt button instead of echo on speakers',
    'Call summary added to the chat after hanging up',
    'Read aloud with sentence highlighting',
    'Optional offline Whisper and Kokoro voice',
    'Speaking speed, voice choice and microphone test',
    'Plain-language Voice settings with a readiness check',
  ],
  image: {
    id: 'overview',
    title: 'A voice call in the desktop app',
    description: 'Add a capture of the full-screen call view with the animated orb, live captions, the transcript panel and the call controls.',
  },
  sections: [
    {
      id: 'dictation',
      title: 'Dictate into any message box',
      paragraphs: [
        'Click the microphone in the chat, Ask Finance, the side chat or the Desktop Crew and speak. FlexCrew waits for a pause, turns the phrase into text and inserts it where your cursor is, so you can dictate into the middle of a message as well as at the end. A small strip shows what it is hearing and explains any problem, such as a blocked microphone.',
        'Hold-to-talk works the same way from the keyboard: hold your shortcut, speak, and let go. You set the shortcut in Settings → Voice by pressing the keys you want, not by typing key names. Hold-to-talk always needs a modifier such as Alt, Ctrl or Cmd, so it never interferes with normal typing.',
      ],
      example: 'Hold Alt+Space and say: "Rename the helper to formatInvoiceTotal and update its two callers." Check the text, then press Enter.',
    },
    {
      id: 'calls',
      title: 'Have a spoken conversation with the model you already use',
      paragraphs: [
        'Start a call from the phone button in Chat, Cowork, Code, Design or Diagram. In the default mode FlexCrew listens until you pause, turns your words into text, sends them to your current chat model as a normal turn and reads the answer back as it is written, one sentence at a time. Because it is a normal turn, the model has your project context and tools, and approvals appear just as they do in text chat. Finance and DataHub keep dictation only.',
        'On speakers, the microphone pauses while FlexCrew is talking, so it can never hear and answer itself. Press Interrupt or the Space key to cut in; FlexCrew stops and listens straight away. If you use headphones, you can turn on "Interrupt by talking" in Settings → Voice and simply start speaking.',
        'Hanging up while FlexCrew is still answering stops the reply. Everything you said is already in the chat, and the part of the answer written so far is kept.',
      ],
      image: {
        id: 'call-controls',
        title: 'Captions, Interrupt and the call controls',
        description: 'Add a capture of a call while FlexCrew is speaking, showing the Interrupt button, captions and the mute, camera, screen and end-call controls.',
      },
    },
    {
      id: 'live-voice',
      title: 'Use a live OpenAI or Gemini voice when you want a faster conversation',
      paragraphs: [
        'With an OpenAI or Google API key saved, a call can use OpenAI Realtime or Gemini Live instead. The live model hears your voice and answers in one stream, so replies start quickly and you can interrupt mid-sentence. When the conversation needs work in your project, the live voice hands the task to FlexCrew, which runs it through the normal agent with the usual approvals.',
        'Smart Auto pairs an OpenAI or Google chat model with the matching live voice and keeps every other model on your chosen chat model. You can also pin a live provider in Settings or switch a single call to it from the call menu. Options that need a key you have not added are greyed out with the reason, and API keys stay in the desktop app\'s main process; the call window only receives a short-lived session secret.',
      ],
    },
    {
      id: 'screen-camera',
      title: 'Show your screen or camera during a call',
      paragraphs: [
        'Share a screen, a window or your camera from the call controls; nothing is captured until you choose a source. Live calls watch continuously, sending a fresh frame every second or two. Calls with your chat model attach a snapshot of what you are sharing each time you finish speaking, and "Snap & Ask" asks about the current frame right away.',
        'Your chat model needs to understand images for this to help. If it does not, the preview says so and no picture is sent.',
      ],
      example: 'Share the browser window with the failing page and ask: "Why is this form showing a validation error when every field looks filled in?"',
    },
    {
      id: 'summary',
      title: 'Get a summary in the chat when you hang up',
      paragraphs: [
        'After a call with a real conversation in it, FlexCrew adds a short note to the same chat with what you talked about, any decisions, and follow-up tasks as checkboxes. It is written by your chat model from what was actually said, in the language you spoke. Very short calls are skipped, and the note is never written into a different chat if you switched chats during the call.',
        'Turn it off in Settings → Voice if you prefer to keep only the call messages.',
      ],
    },
    {
      id: 'read-aloud',
      title: 'Have any reply read aloud, and follow along as it is spoken',
      paragraphs: [
        'Every agent reply has a Read aloud button next to Copy. FlexCrew speaks the reply in the voice and at the speed chosen in Settings, starting after the first sentence instead of waiting for the whole answer. Formatting and links are spoken naturally and code blocks are summarised rather than read character by character. Only one message plays at a time.',
        'The sentence being spoken is highlighted in the message as it goes, without changing the message itself, so it is easy to follow along and to see where to stop.',
      ],
      image: {
        id: 'read-aloud',
        title: 'Read aloud with the current sentence highlighted',
        description: 'Add a capture of an agent reply being read aloud, with one sentence highlighted and the Stop button visible.',
      },
    },
    {
      id: 'offline',
      title: 'Keep speech on your computer with optional offline voice',
      paragraphs: [
        'Voice works without extra downloads by using your computer\'s built-in speech or a cloud key. For private, free speech you can download two small models from Settings → Voice: Whisper, which understands what you say, and Kokoro, which gives FlexCrew a natural voice. After the one-time download, speech is processed on your computer and never uploaded.',
        'Downloads are pinned to a fixed version and every file is checked against its expected fingerprint before it is used. The settings page shows where the models are stored and lets you remove them to free space.',
      ],
    },
    {
      id: 'settings',
      title: 'Plain-language settings with a readiness check',
      paragraphs: [
        'Settings → Voice starts with "Is voice ready?": whether the microphone is allowed, what will understand your voice, what will read replies, and what kind of call you would get with your current model. Below it you choose a microphone and language, test the microphone and see what FlexCrew heard, pick a voice and speaking speed, and decide how calls behave. Technical service choices sit under Advanced.',
      ],
    },
  ],
  workflow: [
    'Open Settings → Voice, allow the microphone and run the microphone test.',
    'Dictate with the microphone button or your hold-to-talk shortcut.',
    'Start a call, share your screen if it helps, and press Interrupt to cut in.',
    'Hang up and review the call summary in the chat, or press Read aloud on any reply.',
  ],
  notes: [
    'Voice is part of the FlexCrew desktop app.',
    'Live voice needs your own OpenAI or Google API key; provider charges apply. Calls with your chat model work with any configured model.',
    'Gemini Live has no speaking-speed control, so it keeps its own pace.',
    'Approvals still apply to anything a call asks FlexCrew to do in your workspace.',
  ],
  related: ['desktop-crew', 'models', 'permissions', 'sessions'],
};
