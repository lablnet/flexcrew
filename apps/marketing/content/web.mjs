/** The web app being built in apps/web and apps/server. Source of truth: docs/web-app.md. */
import { repoUrl } from './project.mjs';

/** @type {import('../src/components/FeatureDirectory.js').Feature} */
export const webWorkspace = {
  slug: 'web-workspace',
  title: 'Web workspace',
  category: 'Ways to work',
  status: 'building',
  eyebrow: 'BEING BUILT IN THE OPEN.',
  headline: 'Your crew in the browser.',
  summary: 'A web version of FlexCrew with the same look as the desktop app. A first version already runs from source, and the other workspaces are on their way.',
  intro: [
    'We are building FlexCrew for the browser, with its own server for accounts, chats and files. It shares its design with the desktop app, so moving between the two should feel familiar.',
    'It is not a service you can sign up for yet. The code is in the public repository, and you can run it on your own computer today.',
  ],
  highlights: ['Chats in the browser', 'Project files with an editor', 'Commands in an isolated sandbox', 'Your own model keys'],
  image: {
    id: 'overview',
    title: 'FlexCrew in the browser',
    description: 'The FlexCrew web workspace. A picture will follow when this version is closer to release.',
  },
  sections: [
    {
      id: 'works',
      title: 'What already works',
      paragraphs: [
        'You can create an account, chat with OpenAI, Anthropic, Gemini or an OpenAI-compatible model using your own key, attach files and images, search your chats, and edit a message to try a different direction.',
        'A chat can have a workspace with project files, an editor and a terminal. The agent runs commands in an isolated sandbox without internet access. Your model keys are stored encrypted and are never shown again.',
      ],
    },
    {
      id: 'next',
      title: 'What we are working on',
      paragraphs: [
        'The current work brings the web closer to the desktop app: Cowork, Design, Diagram, DataHub and Finance in the browser, along with scheduled tasks, connectors, skills and voice.',
        'Some things will stay in the desktop app because they need your own computer, such as the Desktop Crew, screenshots and your own terminal.',
      ],
    },
    {
      id: 'try',
      title: 'Run it yourself',
      paragraphs: ['You need Docker and a clone of the repository. The guide on GitHub starts the database, the server and the web app on your computer.'],
      link: { label: 'Web app guide on GitHub', href: `${repoUrl}/blob/main/docs/web-app.md` },
    },
  ],
  workflow: [
    'Start the web app from source with the guide.',
    'Create an account and add your own model key.',
    'Create a workspace, attach it to a chat and give the agent a task.',
    'Tell us on GitHub what is missing.',
  ],
  notes: ['In progress, with no release date yet. Details may change.', 'There is no FlexCrew-hosted version to sign up for today.', 'Chats do not move between the desktop app and the web yet.'],
  related: ['code', 'terminal', 'cowork'],
};
