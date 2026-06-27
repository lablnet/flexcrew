import { dispatchAppCommand } from '../../lib/appCommands.js';

interface EmptyContent {
  title: string;
  subtitle: string;
  suggestions: string[];
}

/** Copy and starter prompts per workspace. Prompts prefill the composer so users can edit before sending. */
const CONTENT: Record<string, EmptyContent> = {
  chat: {
    title: 'What can I help you with?',
    subtitle: 'Ask questions, explore ideas, or read files. Chat never writes files or runs commands.',
    suggestions: ['Explain this codebase to me', 'Help me plan my week', 'Summarize a document'],
  },
  cowork: {
    title: 'Let’s knock something off your list',
    subtitle: 'Work with documents, files, email, calendars and your CRM. Connect apps in Settings → Connectors.',
    suggestions: ['Optimize my week', 'Organize my screenshots', 'Draft a status update from my recent files'],
  },
  code: {
    title: 'What can I help you build?',
    subtitle: 'Write code, debug issues, run tests or refactor your project.',
    suggestions: ['Find and fix a bug', 'Add tests for the latest change', 'Refactor a module for clarity'],
  },
  design: {
    title: 'Describe your design',
    subtitle: 'Attach screenshots or references, then ask for a landing page, dashboard or any UI.',
    suggestions: ['A landing page for a developer tool', 'An analytics dashboard', 'A mobile onboarding flow'],
  },
  diagram: {
    title: 'Describe your diagram',
    subtitle: 'Flowcharts, sequence diagrams, ER schemas or system architecture, or attach a codebase.',
    suggestions: ['A system architecture diagram', 'An ER diagram of the database', 'A sequence diagram of login'],
  },
  datahub: {
    title: 'What data do you want to extract?',
    subtitle: 'Give me a URL and the fields you need. I’ll build a reusable extraction template.',
    suggestions: ['Extract company name, website and description from a URL', 'List all saved datasets and their latest row counts'],
  },
};

const FALLBACK = CONTENT.chat!;

/** Quiet start screen: one heading, one line of context, a few suggestion chips. */
export function ChatEmptyState({ activeTab, error }: { activeTab: string; error?: string | null }) {
  const content = CONTENT[activeTab] ?? FALLBACK;
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col items-center justify-center px-6 py-12 text-center">
      <h1 className="m-0 text-2xl font-semibold text-white">{content.title}</h1>
      <p className="mt-3 max-w-md text-sm leading-relaxed text-subtle">{content.subtitle}</p>
      <div className="mt-6 flex flex-wrap justify-center gap-2">
        {content.suggestions.map(text => (
          <button key={text} type="button" onClick={() => dispatchAppCommand({ type: 'prefill-composer', text })}
            className="cursor-pointer rounded-full border border-white/10 bg-transparent px-3.5 py-1.5 text-xs text-subtle-light transition hover:bg-white/[0.06] hover:text-white">
            {text}
          </button>
        ))}
      </div>
      {error && <div role="alert" className="mt-6 w-full rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-left text-sm text-red-300">{error}</div>}
    </div>
  );
}
