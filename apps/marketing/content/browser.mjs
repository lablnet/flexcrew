/** Agent browser and Chrome bridge guide, shared by Astro and the static page generator. */
export const chromeStoreUrl = 'https://chromewebstore.google.com/detail/flexcrew-browser-bridge/hjbdconmpggikfplejakokjodfehngkb';

/** @type {import('../src/components/FeatureDirectory.js').Feature} */
export const browser = {
  slug: 'browser',
  title: 'Agent browser & Chrome bridge',
  category: 'Automation & extensions',
  status: 'current',
  eyebrow: 'A REAL BROWSER. YOUR LOGINS. YOUR RULES.',
  headline: 'Watch your agent browse the web — in a browser that feels like yours.',
  summary:
    'A full browser beside your chat, with tabs, bookmarks, profiles and per-site rules, or a bridge that lets the agent work in your own Chrome with the accounts you are already signed into.',
  highlights: [
    'Tabs, address bar & bookmarks',
    'Resizable, fill-the-panel layout',
    'Clear "who is in control" bar',
    'Browser profiles',
    'Import from Chrome, Firefox & more',
    'Per-site allow / ask / block',
    'Connected Chrome via extension',
    'Agent tabs close when the task is done',
  ],
  intro: [
    'Many tasks end up on a website: checking an account, collecting information, filling in a form, or looking into why a page is broken. FlexCrew gives the agent a browser you can see. It sits next to the conversation, so you can follow every page the agent opens and step in at any moment.',
    'You can use the built-in browser, which has its own tabs, bookmarks, history and separate profiles, or connect the agent to your everyday Chrome with the FlexCrew Browser Bridge extension. Either way you decide which sites the agent may use, and you can take over with a single click.',
  ],
  image: {
    id: 'overview',
    title: 'The browser beside your conversation',
    description:
      'Add a desktop capture of a chat with the browser panel open: tabs, address bar, bookmarks bar and the agent status bar. Use a public demo site.',
  },
  sections: [
    {
      id: 'connect-chrome',
      title: 'Connect Chrome to FlexCrew Desktop',
      paragraphs: [
        'Open FlexCrew Desktop on the same computer as Chrome. Install the extension in the Chrome profile you want to use for your tasks.',
      ],
      link: { label: 'Get FlexCrew Browser Bridge on the Chrome Web Store', href: chromeStoreUrl },
      steps: [
        'On the store page, click Add to Chrome, then Add extension.',
        'In FlexCrew Desktop, open Settings → Browser & network. Under Browser Engine & Connected Chrome Bridge, click Install Native Host. This sets up the local connection between Chrome and the desktop app.',
        'In Chrome, open the Extensions menu (the puzzle piece), choose FlexCrew Browser Bridge and click Reconnect to Desktop. The popup should say “Connected to FlexCrew Desktop”.',
        'Back in FlexCrew’s browser settings, select Connected Chrome (Extension). Open DataHub and try the request below. Look for a blue FlexCrew tab group in Chrome and the heading “Example Domain” in the reply.',
      ],
      example: 'Open example.com in my Chrome and tell me the main heading.',
    },
    {
      id: 'real-browser',
      title: 'It looks and works like a browser',
      paragraphs: [
        'The panel has what you expect from a desktop browser: tabs across the top that shrink to share the space, back, forward and reload, and a rounded address bar showing a lock for secure sites. Start typing and it suggests pages from your bookmarks and history. Press ⌘L to jump to the address bar, ⌘T for a new tab, and Esc to put back the current address.',
        'Click the star to bookmark a page; bookmarks appear in a bar under the toolbar. The ⋮ menu holds everything else: desktop, tablet or phone view, recording your own actions, picking page elements for a reusable template, switching between the built-in browser and your Chrome, opening the browser in its own window, and browser settings.',
      ],
    },
    {
      id: 'room-to-work',
      title: 'Make it as big as the task needs',
      paragraphs: [
        'Drag the edge of the side panel to make the browser wider, anywhere from a narrow column up to nearly the whole window, and drag its bottom edge to make it taller. Double-click either edge, or use the expand button, to fill the panel; do it again to go back. FlexCrew remembers the sizes you choose.',
        'When the panel is narrow, the toolbar drops secondary controls instead of squashing everything, so the address bar and the agent status stay readable.',
      ],
    },
    {
      id: 'in-control',
      title: 'Always know who is in control',
      paragraphs: [
        'A status bar under the toolbar says plainly what is happening: the agent can use the page, you have control, the agent is waiting for you to finish signing in, or your actions are being recorded. It always offers one matching action, such as Pause agent or Let agent continue.',
        'Taking over is simple: click or type in the page and the agent pauses immediately. Things that are not you — a site redirecting, a page opening a pop-up, or the browser being collapsed or covered by a dialog — do not pause the agent, so a task is not interrupted halfway through for no reason.',
      ],
    },
    {
      id: 'profiles',
      title: 'Separate profiles for separate work',
      paragraphs: [
        'Browser profiles keep logins apart, the way profiles in Chrome do. The Default profile remembers cookies and logins across chats and restarts. The Isolated profile gives every chat a clean, temporary session that is forgotten afterwards. You can create more, for example Work and Personal.',
        'Each profile has its own cookies, bookmarks and history. Pick a profile from the avatar button in a chat to use it for just that conversation; the profile chosen in Settings is the default for new chats. Deleting a profile also deletes its saved cookies and site data from your computer.',
      ],
      image: {
        id: 'profiles',
        title: 'Profiles, cookies and history',
        description:
          'Add a capture of Settings → Browser & network showing the profile list and the cookies-by-site summary, using a demo profile.',
      },
    },
    {
      id: 'import',
      title: 'Bring your bookmarks and logins with you',
      paragraphs: [
        'Import bookmarks and history from Chrome, Arc, Brave, Edge, Vivaldi, Chromium and Firefox, and history from Safari. You choose which browser profile to import from and which FlexCrew profile receives the data, and you can limit an import to specific sites, such as github.com.',
        'On a Mac you can also import cookies from Chromium browsers and Firefox, so you stay signed in. macOS asks for your permission before FlexCrew can read a browser\'s cookie key. On Windows and Linux, browsers encrypt cookies in a way other apps cannot read, so FlexCrew explains this and suggests the Chrome bridge or a cookie file instead. Exported bookmark files and cookie files (JSON or cookies.txt) can be imported on every platform.',
      ],
    },
    {
      id: 'site-permissions',
      title: 'Decide which sites the agent may use',
      paragraphs: [
        'Site permissions let you set a rule per website: Allow, Ask or Block. A rule for bank.com also covers its subdomains, and a more specific rule wins, so you can block a whole domain but allow its documentation site. The address bar shows a shield on sites that are set to Ask or Block.',
        'The rules are checked before every agent action, in the built-in browser and in your connected Chrome. On a blocked site the agent is refused; on an Ask site it stops and hands the page to you until you change the rule.',
      ],
      image: {
        id: 'site-permissions',
        title: 'Allow, ask or block, per site',
        description:
          'Add a capture of the site permissions list with a few demo domains set to Allow, Ask and Block.',
      },
    },
    {
      id: 'chrome-bridge',
      title: 'Let the agent work in your own Chrome',
      paragraphs: [
        'With the FlexCrew Browser Bridge extension, the agent can work in the Chrome you use every day, with the accounts you are already signed into. Single sign-on, passkeys and two-factor sign-ins keep working, and no passwords or cookies are copied into FlexCrew. It also works in other Chromium browsers such as Arc, Brave, Edge and Vivaldi.',
        'The agent only ever works in tabs inside a blue "FlexCrew" tab group. It never acts on your other tabs and cannot see them. If it has no tab of its own yet, it opens a new one instead of taking over the tab you are using, and when the task is finished it closes the tabs it opened. Tabs you opened yourself stay open.',
        'For debugging web pages, the agent can also read the console messages and network requests of its own tab. While it does, Chrome shows its standard "started debugging this browser" banner.',
      ],
    },
    {
      id: 'how-the-bridge-works',
      title: 'How the bridge connects, and why it is safe',
      paragraphs: [
        'The extension talks only to the FlexCrew app on your own computer, using Chrome\'s built-in native messaging. Chrome starts a small FlexCrew helper program, and it will only do that for the FlexCrew extension: the helper is registered for the extension\'s exact ID. The extension has no server of its own.',
        'The helper connects to FlexCrew through a private local connection that only your user account can open, and it must present a secret token that FlexCrew creates fresh every time it starts. Before each action FlexCrew checks your site permissions against the address of the actual Chrome tab, and the extension checks again that the tab has not moved to another page before it acts.',
      ],
    },
    {
      id: 'privacy',
      title: 'Your browsing stays yours',
      paragraphs: [
        'The extension does not collect analytics, show ads, or send data to FlexCrew or anyone else. What it reads from a page goes to the FlexCrew app on your computer, and only while the agent is doing a task you asked for. As with any FlexCrew task, the agent may include that content in requests to the AI model provider you chose; with a local model, it stays on your computer.',
        'Read the full Chrome extension privacy policy at flexcrew.dev/chrome/privacy/.',
      ],
    },
  ],
  workflow: [
    'Open the browser from the globe button in a Cowork or Code chat, or use it in DataHub.',
    'Browse yourself, or ask the agent to do a task on a website and follow along.',
    'Set site permissions and profiles in Settings → Browser & network.',
    'Click in the page whenever you want to take over; choose "Let agent continue" to hand it back.',
  ],
  notes: [
    'Cookie import from other browsers is available on macOS. On Windows and Linux, use the Chrome bridge or import a cookie file.',
    'The Chrome bridge works with Chromium-based browsers (Chrome, Arc, Brave, Edge, Vivaldi, Chromium). Firefox and Safari are not supported for the bridge.',
    'If the popup says Disconnected, keep FlexCrew Desktop open, check that its browser settings show the host installed for Chrome, then click Reconnect to Desktop in the extension.',
  ],
  related: ['datahub', 'permissions', 'desktop-control'],
};
