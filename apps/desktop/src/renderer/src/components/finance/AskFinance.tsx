import { ArrowUp, ChartNoAxesCombined, ListChecks, MessageSquarePlus, Sparkles, Square, Wallet } from 'lucide-react';
import type { ChatMessage, SkillInfo } from '../../../../shared/types.js';
import type { FinanceProposalController } from '../../hooks/useFinanceProposals.js';
import { ChatView } from '../chat/ChatView.js';
import { useSkillMentionMenu } from '../../hooks/useSkillMentionMenu.js';
import { SkillMentionMenu } from '../chat/SkillMentionMenu.js';
import { useFinanceAsk } from '../../hooks/useFinanceAsk.js';
import { VoiceInputButton } from '../chat/attachments/VoiceInputButton.js';
import { DictationStatusStrip } from '../chat/attachments/DictationStatusStrip.js';
import { QueuedMessages } from '@flexcrew/ui';
import { financeToolOutputRenderer } from './financeToolOutput.js';
import { financeButton } from './styles.js';

export interface AskFinanceProps {
  workspaceId?: string;
  workspaceName?: string;
  revision?: number;
  sessionName: string;
  model?: string;
  agentReady: boolean;
  dirty: boolean;
  messages: ChatMessage[];
  streamText: string;
  processing: boolean;
  error: string | null;
  status: string;
  skills?: SkillInfo[];
  onInterrupt: () => void;
  /** Renders agent proposals as approval cards; owned by useFinanceProposals. */
  financeProposals?: FinanceProposalController;
}

interface FinanceConversationProps extends AskFinanceProps {
  busy: boolean;
  onExploreSample: () => void;
  onImport: () => void;
  onNewChat: () => Promise<void>;
  onShowEvidence: () => void;
}

const suggestions = [
  { title: 'Understand a change', text: 'Why did spending change in the latest month?', icon: ChartNoAxesCombined },
  { title: 'Review my budget', text: 'Which categories exceed their budgets?', icon: ListChecks },
  { title: 'Explore a decision', text: 'Compare my saved scenarios and explain their runway.', icon: Sparkles },
];

/** Full-height conversation with the same message/tool renderer as the other agent workspaces. */
export function AskFinance(props: FinanceConversationProps) {
  const {
    question, setQuestion, error, setError, composer, working, canAsk, hasSavedWorkspace, messages, empty, ask,
    sendOnEnter: baseKeyDown, submitComposer, dictation, queue, queueing,
  } = useFinanceAsk({
    sessionName: props.sessionName, workspaceId: props.workspaceId, revision: props.revision, agentReady: props.agentReady, dirty: props.dirty,
    busy: props.busy, processing: props.processing, messages: props.messages, streamText: props.streamText,
  });

  const {
    showSkillMenu,
    skillQuery,
    filteredSkills,
    selectedIndex: skillSelectedIndex,
    setSelectedIndex: setSkillSelectedIndex,
    applySkill,
    onKeyDown,
  } = useSkillMentionMenu({
    text: question,
    setText: setQuestion,
    skills: props.skills ?? [],
    textareaRef: composer,
    baseKeyDown,
  });

  return (
    <section aria-label="Finance conversation" className="flex flex-1 flex-col min-h-0 min-w-0 bg-background">
      <div className="flex items-center justify-between gap-3 border-b border-white/[0.06] px-5 py-3 shrink-0">
        <div className="min-w-0">
          <h2 className="m-0 text-sm font-medium text-zinc-100 truncate">{props.workspaceName || 'Ask Finance'}</h2>
          <p className="mt-1 mb-0 text-[11px] text-zinc-500 truncate">Finance agent{props.model ? ` · ${props.model}` : ''} · calculations with source evidence</p>
        </div>
        <button type="button" className="shrink-0 rounded-lg p-2 text-zinc-400 hover:bg-white/5 hover:text-indigo-300 disabled:opacity-40" aria-label="New Finance conversation" title="New conversation" disabled={!canAsk || working} onClick={() => void props.onNewChat().catch((failure) => setError((failure as Error).message))}><MessageSquarePlus size={17} /></button>
      </div>

      {empty ? (
        <div className="flex-1 min-h-0 overflow-y-auto px-5 py-[clamp(0.75rem,4vh,2rem)] flex flex-col">
          <div className="m-auto w-full max-w-xl py-[clamp(0rem,3vh,1.5rem)]">
            <div className="mx-auto mb-[clamp(0.625rem,2.5vh,1.25rem)] flex h-[clamp(2.5rem,8vh,3.5rem)] w-[clamp(2.5rem,8vh,3.5rem)] items-center justify-center rounded-2xl bg-indigo-500/15 ring-1 ring-indigo-400/20"><Wallet size={26} className="text-indigo-300" /></div>
            <p className="m-0 text-center text-[10px] uppercase tracking-widest font-medium text-indigo-300">Your Finance agent</p>
            <h3 className="my-[clamp(0.375rem,1.5vh,0.75rem)] text-center text-2xl font-semibold text-white">Let’s make sense of your numbers</h3>
            <p className="mx-auto max-w-md text-center text-sm leading-relaxed text-zinc-400">Ask what changed, check your budget, or explore your next business decision. I’ll show the calculations and the records behind the answer.</p>
            <div className="mt-7 grid gap-2">
              {suggestions.map(({ title, text, icon: Icon }) => (
                <button type="button" key={title} aria-label={text} disabled={!canAsk} onClick={() => { ask(text); }} className="flex items-center gap-3 rounded-xl border border-white/[0.07] bg-white/[0.02] p-3 text-left transition hover:border-indigo-400/30 hover:bg-indigo-500/5 disabled:opacity-50">
                  <Icon size={18} className="shrink-0 text-indigo-400" />
                  <span><span className="block text-xs font-medium text-zinc-200">{title}</span><span className="mt-1 block text-xs text-zinc-500">{text}</span></span>
                </button>
              ))}
            </div>
            {!props.workspaceName && <div className="mt-6 flex flex-wrap justify-center gap-2"><button type="button" className={financeButton} disabled={props.busy || working} onClick={props.onExploreSample}>Explore sample business</button><button type="button" className={financeButton} disabled={props.busy || working} onClick={props.onImport}>Import CSV / XLSX</button></div>}
          </div>
        </div>
      ) : (
        <ChatView
          activeTab="chat"
          agentMode="finance"
          sessionName={props.sessionName}
          messages={messages}
          streamText={props.streamText}
          processing={working}
          status={props.status}
          error={null}
          onSend={(text) => { ask(text); }}
          showPrompts={props.agentReady}
          renderToolOutput={props.financeProposals ? financeToolOutputRenderer(props.financeProposals, working) : undefined}
        />
      )}

      <div className="shrink-0 px-4 pb-4 pt-2 sm:px-6">
        <div className="mx-auto max-w-3xl">
          {(error || props.error) && <p role="alert" className="mb-3 rounded-lg border border-amber-400/20 bg-amber-400/5 p-3 text-xs text-amber-300">{error || props.error}</p>}
          <form aria-label="Finance message composer" className="relative rounded-2xl border border-white/[0.08] bg-surface-elevated p-3.5 shadow-xl shadow-black/10 ring-1 ring-white/[0.03]" onSubmit={(event) => { event.preventDefault(); void submitComposer(); }}>
            {showSkillMenu && (
              <SkillMentionMenu
                skills={filteredSkills}
                query={skillQuery}
                selectedIndex={skillSelectedIndex}
                onSelect={applySkill}
                onHover={setSkillSelectedIndex}
              />
            )}
            <QueuedMessages queue={queue} onEdit={queueing.editQueued} className="mb-3" />
            <DictationStatusStrip {...dictation.strip} />
            <label className="block"><span className="sr-only">Your question</span><textarea ref={composer} rows={2} maxLength={20000} value={question} disabled={!canAsk} onChange={(event) => setQuestion(event.target.value)} onKeyDown={onKeyDown} placeholder={!props.workspaceName ? 'Import data to start your Finance conversation…' : props.dirty ? 'Save your workspace changes to continue…' : queue.waiting ? queueing.waitingPlaceholder : 'Ask about your cash, budgets, or next decision… Type @ for skills'} className="w-full max-h-40 resize-y bg-transparent border-0 text-sm leading-relaxed text-white placeholder:text-zinc-500 focus:outline-none disabled:cursor-not-allowed" /></label>
            <div className="mt-3 flex items-center justify-between gap-3">
              <button type="button" onClick={props.onShowEvidence} className="text-[11px] text-zinc-400 hover:text-indigo-300">{props.dirty ? 'Unsaved workspace changes' : hasSavedWorkspace ? `Saved workspace · revision ${props.revision}` : 'Connect your financial data'}</button>
              <div className="flex items-center gap-2">
                <VoiceInputButton {...dictation.button} />
                {working && <button type="button" aria-label="Stop Finance response" title="Stop" onClick={props.onInterrupt} className="rounded-lg bg-indigo-500/20 p-2 text-indigo-200 hover:bg-indigo-500/30"><Square size={16} /></button>}
                <button type="submit" aria-label={queue.waiting ? 'Add Finance message to queue' : 'Send Finance message'} title={queue.waiting ? queueing.queueHint : 'Send message'} disabled={!canAsk || !question.trim()} className="rounded-lg bg-indigo-500 p-2 text-brand-on hover:bg-indigo-400 disabled:bg-white/5 disabled:text-zinc-600"><ArrowUp size={17} /></button>
              </div>
            </div>
          </form>
          <p className="mb-0 mt-2 text-center text-[10px] text-zinc-600">{props.dirty ? 'Save or discard your draft before asking. ' : ''}Review the evidence and assumptions. Cash movement is not accounting profit.</p>
        </div>
      </div>
    </section>
  );
}
