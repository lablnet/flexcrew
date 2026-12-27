import { CircleDot, Ghost } from 'lucide-react';
import { useIncognito } from '../../contexts/IncognitoContext.js';
import { INCOGNITO_COPY } from '../../lib/incognito.js';
import { dispatchAppCommand } from '../../lib/appCommands.js';
import { useNewChatIssues } from '../../hooks/useNewChatIssues.js';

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
  const issues = useNewChatIssues(activeTab === 'code');
  const incognito = useIncognito();
  return (
    <div data-chat-start className="mx-auto flex w-full max-w-2xl flex-1 flex-col items-center justify-center px-6 py-[clamp(0.5rem,6vh,3rem)] text-center">
      {incognito.active && <Ghost className="mb-3 h-8 w-8 text-subtle-light" aria-hidden="true" />}
      <h1 className="m-0 text-2xl font-semibold text-white">{incognito.active ? INCOGNITO_COPY.title : content.title}</h1>
      <p className="mt-[clamp(0.375rem,1.5vh,0.75rem)] max-w-md text-sm leading-relaxed text-subtle">{incognito.active ? INCOGNITO_COPY.notice : content.subtitle}</p>
      <div className="mt-[clamp(0.75rem,3vh,1.5rem)] flex flex-wrap justify-center gap-2">
        {content.suggestions.map(text => (
          <button key={text} type="button" onClick={() => dispatchAppCommand({ type: 'prefill-composer', text })}
            className="cursor-pointer rounded-full border border-white/10 bg-transparent px-3.5 py-1.5 text-xs text-subtle-light transition hover:bg-white/[0.06] hover:text-white">
            {text}
          </button>
        ))}
      </div>
      {issues.issues.length > 0 && (
        <div aria-label="Open issues" className="mt-6 w-full max-w-md text-left">
          <p className="m-0 mb-1.5 text-center text-2xs uppercase tracking-wide text-subtle">Or start from an open issue</p>
          <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
            {issues.issues.map(issue => (
              <li key={issue.number}>
                <button type="button" onClick={() => void issues.choose(issue)} disabled={issues.starting !== null}
                  className="flex w-full cursor-pointer items-center gap-2 rounded-lg border-0 bg-transparent px-2 py-1.5 text-left text-xs text-subtle-light transition hover:bg-white/[0.06] hover:text-white disabled:cursor-default disabled:opacity-50">
                  <CircleDot size={12} className="shrink-0 text-emerald-400" />
                  <span className="shrink-0 font-mono text-2xs text-subtle">#{issue.number}</span>
                  <span className="min-w-0 flex-1 truncate">{issue.title}</span>
                </button>
              </li>
            ))}
          </ul>
          {issues.error && <p role="alert" className="m-0 mt-1 text-2xs text-amber-300">{issues.error}</p>}
        </div>
      )}
      {error && <div role="alert" className="mt-6 w-full rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-left text-sm text-red-300">{error}</div>}
    </div>
  );
}
