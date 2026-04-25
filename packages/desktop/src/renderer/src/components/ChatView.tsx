import { useState, useEffect, useMemo, useRef, type KeyboardEvent } from 'react';
import { 
  Briefcase, 
  Hammer, 
  Loader2, 
  Plus, 
  Mic, 
  Folder, 
  Hand, 
  Zap, 
  Paperclip,
  Flame,
  Layout,
  Sun,
  ChevronRight,
  ChevronDown,
  Check
} from 'lucide-react';
import type { AgentMode } from '@agentbuild/core/types/agent.js';
import type { ChatMessage } from '../../../shared/types.js';
import { MessageBubble } from './MessageBubble.js';
import { ToolOutputBlock } from './ToolOutputBlock.js';
import { groupToolMessages, isToolOutputItem } from '../utils/groupToolMessages.js';
import { cn } from '@lablnet/ui';
import { CoworkFolderList } from './CoworkFolderList.js';

interface ChatViewProps {
  agentMode: AgentMode;
  activeTab: 'chat' | 'cowork' | 'code';
  coworkWorkspaceFolder?: string;
  coworkConnectedDirs?: string[];
  codeWorkspaceFolder?: string;
  messages: ChatMessage[];
  streamText: string;
  processing: boolean;
  status: string;
  error: string | null;
  onSend: (text: string) => void;
  onPickCoworkFolder?: () => void;
  onRemoveCoworkFolder?: (path: string) => void;
  onSetCoworkPrimaryFolder?: (path: string) => void;
  onCreateCoworkProject?: () => void;
}

const AgentBuildLogo = () => (
  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" className="text-[#6366f1] shrink-0">
    <path d="M12 2L2 7L12 12L22 7L12 2Z" fill="currentColor" fillOpacity="0.3" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"/>
    <path d="M2 17L12 22L22 17" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
    <path d="M2 12L12 17L22 12" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
  </svg>
);

function folderLabel(path: string | undefined, extraCount = 0): string {
  if (!path) return 'Choose a folder';
  const parts = path.split(/[/\\]/).filter(Boolean);
  const name = parts[parts.length - 1] ?? path;
  if (extraCount > 0) return `${name} +${extraCount}`;
  return name;
}

export function ChatView({
  agentMode,
  activeTab,
  coworkWorkspaceFolder,
  coworkConnectedDirs = [],
  codeWorkspaceFolder,
  messages,
  streamText,
  processing,
  status,
  error,
  onSend,
  onPickCoworkFolder,
  onRemoveCoworkFolder,
  onSetCoworkPrimaryFolder,
  onCreateCoworkProject,
}: ChatViewProps) {
  const bottomRef = useRef<HTMLDivElement>(null);
  const [inputText, setInputText] = useState('');
  
  // Reference agentMode to satisfy compiler
  void agentMode;
  void codeWorkspaceFolder;
  
  // Dropdown UI states
  const [showAddMenu, setShowAddMenu] = useState(false);
  const [showProjectMenu, setShowProjectMenu] = useState(false);
  const [showAskMenu, setShowAskMenu] = useState(false);
  const [askMode, setAskMode] = useState<'ask' | 'act'>('ask');

  const displayItems = useMemo(
    () => groupToolMessages(messages, { processing }),
    [messages, processing],
  );

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streamText, processing]);

  const showEmpty = messages.length === 0 && !processing && !streamText;

  const handleSend = () => {
    if (!inputText.trim()) return;
    onSend(inputText.trim());
    setInputText('');
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  return (
    <div 
      className={cn(
        "flex-1 overflow-y-auto text-white flex flex-col relative min-h-0",
        showEmpty && activeTab === 'cowork' 
          ? "bg-[#161619] bg-[radial-gradient(rgba(255,255,255,0.03)_1px,transparent_1px)] [background-size:18px_18px]" 
          : "bg-background"
      )}
    >
      {/* Top What's New button in startup view */}
      {showEmpty && (
        <div className="absolute top-4 right-6 z-10">
          <button className="text-xs bg-transparent border-0 text-[#8e8e93] hover:text-white cursor-pointer transition font-medium">
            What's new
          </button>
        </div>
      )}

      {showEmpty ? (
        <div className="flex-1 flex flex-col items-center justify-center max-w-3xl mx-auto w-full px-6 py-12">
          {activeTab === 'cowork' ? (
            /* Redesigned Cowork Startup Layout */
            <div className="w-full flex flex-col items-stretch">
              
              {/* Star Logo and Serif Title */}
              <div className="flex items-center gap-3 justify-center mb-2">
                <AgentBuildLogo />
                <h1 className="font-serif text-3xl font-medium tracking-tight text-[#e5e5e7] m-0">
                  Let's knock something off your list
                </h1>
              </div>
              
              <p className="text-center text-xs text-muted-foreground/80 mb-8 m-0">
                Learn how to use Cowork safely.
              </p>

              {/* Startup Search/Input container */}
              <div className="relative rounded-2xl border border-white/[0.08] bg-[#1a1a24] shadow-2xl p-4 flex flex-col mb-6">
                <textarea
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder="How can I help you today?"
                  rows={2}
                  className="w-full resize-none bg-transparent border-0 text-sm text-white placeholder:text-muted-foreground/60 focus:outline-none mb-3"
                />

                {/* Bottom Row controls inside input box */}
                <div className="flex items-center justify-between mt-auto">
                  {/* Left: Plus attachment button */}
                  <div className="relative">
                    <button 
                      onClick={() => setShowAddMenu(!showAddMenu)}
                      className="h-8 w-8 rounded-full bg-white/[0.04] hover:bg-white/[0.08] flex items-center justify-center border-0 text-[#a5b4fc] cursor-pointer transition"
                    >
                      <Plus className="h-4 w-4" />
                    </button>

                    {/* Popover Add Menu */}
                    {showAddMenu && (
                      <div className="absolute bottom-10 left-0 bg-[#25252d] border border-white/[0.08] rounded-xl shadow-xl p-1.5 w-52 z-30 flex flex-col">
                        <button className="flex items-center justify-between text-left px-3 py-2 text-xs font-medium text-white hover:bg-white/[0.04] rounded-lg transition bg-transparent border-0 cursor-pointer">
                          <div className="flex items-center gap-2">
                            <Paperclip className="h-3.5 w-3.5 text-muted-foreground" />
                            <span>Add files or photos</span>
                          </div>
                          <span className="text-[10px] text-muted-foreground opacity-60">⌘U</span>
                        </button>

                        <button className="flex items-center justify-between text-left px-3 py-2 text-xs font-medium text-white hover:bg-white/[0.04] rounded-lg transition bg-transparent border-0 cursor-pointer">
                          <div className="flex items-center gap-2">
                            <Briefcase className="h-3.5 w-3.5 text-muted-foreground" />
                            <span>Skills</span>
                          </div>
                          <ChevronRight className="h-3 w-3 text-muted-foreground" />
                        </button>

                        <button className="flex items-center justify-between text-left px-3 py-2 text-xs font-medium text-white hover:bg-white/[0.04] rounded-lg transition bg-transparent border-0 cursor-pointer">
                          <div className="flex items-center gap-2">
                            <Layout className="h-3.5 w-3.5 text-muted-foreground" />
                            <span>Connectors</span>
                          </div>
                          <ChevronRight className="h-3 w-3 text-muted-foreground" />
                        </button>

                        <button className="flex items-center text-left px-3 py-2 text-xs font-medium text-white hover:bg-white/[0.04] rounded-lg transition bg-transparent border-0 cursor-pointer">
                          <div className="flex items-center gap-2">
                            <Flame className="h-3.5 w-3.5 text-muted-foreground" />
                            <span>Add plugins...</span>
                          </div>
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Right: Model selector & Microphone */}
                  <div className="flex items-center gap-2">
                    <button className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] text-xs font-medium border-0 text-[#d1d1d6] cursor-pointer transition">
                      <span>Sonnet 4.6 Medium</span>
                      <ChevronDown className="h-3 w-3" />
                    </button>
                    <button className="h-8 w-8 rounded-full bg-white/[0.04] hover:bg-white/[0.08] flex items-center justify-center border-0 text-[#d1d1d6] cursor-pointer transition">
                      <Mic className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {/* Separator line inside input container */}
                <div className="h-[1px] bg-white/[0.06] my-3" />

                {/* Sub-toolbar inside box */}
                <div className="flex items-center gap-2.5">
                  
                  {/* Project Selector */}
                  <div className="relative">
                    <button 
                      onClick={() => setShowProjectMenu(!showProjectMenu)}
                      className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] text-xs font-medium text-[#d1d1d6] border border-white/[0.04] cursor-pointer transition"
                    >
                      <Folder className="h-3.5 w-3.5 text-muted-foreground" />
                      <span>{folderLabel(coworkWorkspaceFolder, coworkConnectedDirs.length)}</span>
                      <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
                    </button>

                    {/* Popover Projects menu */}
                    {showProjectMenu && (
                      <div className="absolute top-10 left-0 bg-[#25252d] border border-white/[0.08] rounded-xl shadow-xl p-2 w-72 z-30 flex flex-col max-h-80 overflow-y-auto">
                        <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground px-1 mb-2 m-0">
                          Workspace folders
                        </p>
                        {onPickCoworkFolder && onRemoveCoworkFolder && onSetCoworkPrimaryFolder ? (
                          <CoworkFolderList
                            primary={coworkWorkspaceFolder ?? null}
                            connectedDirs={coworkConnectedDirs}
                            compact
                            onAddFolders={() => {
                              setShowProjectMenu(false);
                              onPickCoworkFolder();
                            }}
                            onRemoveFolder={(p) => {
                              void onRemoveCoworkFolder?.(p);
                            }}
                            onSetPrimaryFolder={(p) => {
                              void onSetCoworkPrimaryFolder?.(p);
                            }}
                          />
                        ) : null}
                        <div className="h-[1px] bg-white/[0.06] my-2" />
                        <button
                          type="button"
                          onClick={() => {
                            setShowProjectMenu(false);
                            onCreateCoworkProject?.();
                          }}
                          className="flex items-center gap-2 text-left px-2 py-2 text-xs font-medium text-white hover:bg-white/[0.04] rounded-lg transition bg-transparent border-0 cursor-pointer"
                        >
                          <Plus className="h-3.5 w-3.5 text-muted-foreground" />
                          <span>Create new project</span>
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Ask Permission Selector */}
                  <div className="relative">
                    <button 
                      onClick={() => setShowAskMenu(!showAskMenu)}
                      className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] text-xs font-medium text-[#d1d1d6] border border-white/[0.04] cursor-pointer transition"
                    >
                      <Hand className="h-3.5 w-3.5 text-muted-foreground" />
                      <span>{askMode === 'ask' ? 'Ask' : 'Act'}</span>
                      <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
                    </button>

                    {/* Popover Ask Menu */}
                    {showAskMenu && (
                      <div className="absolute top-10 left-0 bg-[#25252d] border border-white/[0.08] rounded-xl shadow-xl p-1.5 w-64 z-30 flex flex-col">
                        <button 
                          onClick={() => { setAskMode('ask'); setShowAskMenu(false); }}
                          className="flex items-start gap-2.5 text-left px-3 py-2.5 hover:bg-white/[0.04] rounded-lg transition bg-transparent border-0 cursor-pointer"
                        >
                          <Hand className="h-4 w-4 text-white shrink-0 mt-0.5" />
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-semibold text-white">Ask before acting</span>
                              {askMode === 'ask' && <Check className="h-3.5 w-3.5 text-[#3b82f6]" />}
                            </div>
                            <p className="text-[10px] text-muted-foreground mt-0.5 m-0">Claude pauses so you can approve each action.</p>
                          </div>
                        </button>

                        <button 
                          onClick={() => { setAskMode('act'); setShowAskMenu(false); }}
                          className="flex items-start gap-2.5 text-left px-3 py-2.5 hover:bg-white/[0.04] rounded-lg transition bg-transparent border-0 cursor-pointer"
                        >
                          <Flame className="h-4 w-4 text-white shrink-0 mt-0.5" />
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-semibold text-white">Act without asking</span>
                              {askMode === 'act' && <Check className="h-3.5 w-3.5 text-[#3b82f6]" />}
                            </div>
                            <p className="text-[10px] text-muted-foreground mt-0.5 m-0">Claude works without pausing for approval.</p>
                          </div>
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Usage notification */}
                  <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground/60 ml-auto">
                    <Zap className="h-3 w-3 text-yellow-500 fill-current" />
                    <span>2× more usage until July 5</span>
                  </div>
                </div>
              </div>

              {/* Pick a task suggestions section */}
              <div className="text-left">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground/60 mb-3">
                  <Sun className="h-3.5 w-3.5" />
                  <span>Pick a task, any task</span>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <button 
                    onClick={() => setInputText('Optimize my week')}
                    className="flex items-center gap-3 rounded-xl bg-white/[0.03] hover:bg-white/[0.06] border border-white/[0.05] p-3 text-left cursor-pointer transition active:scale-[0.98]"
                  >
                    <div className="h-8 w-8 rounded-lg bg-yellow-500/10 flex items-center justify-center shrink-0">
                      <Sun className="h-4.5 w-4.5 text-yellow-400" />
                    </div>
                    <div>
                      <p className="text-xs font-medium text-white m-0">Optimize my week</p>
                      <p className="text-[10px] text-muted-foreground/60 m-0 mt-0.5">Template task</p>
                    </div>
                  </button>

                  <button 
                    onClick={() => setInputText('Organize my screenshots')}
                    className="flex items-center gap-3 rounded-xl bg-white/[0.03] hover:bg-white/[0.06] border border-white/[0.05] p-3 text-left cursor-pointer transition active:scale-[0.98]"
                  >
                    <div className="h-8 w-8 rounded-lg bg-blue-500/10 flex items-center justify-center shrink-0">
                      <Folder className="h-4.5 w-4.5 text-blue-400" />
                    </div>
                    <div>
                      <p className="text-xs font-medium text-white m-0">Organize my screenshots</p>
                      <p className="text-[10px] text-muted-foreground/60 m-0 mt-0.5">Template task</p>
                    </div>
                  </button>
                </div>
              </div>

            </div>
          ) : (
            /* Original Empty view (Chat / Code modes) */
            <>
              <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-[#6366f1]/20 to-violet-600/20 ring-1 ring-white/[0.08]">
                {activeTab === 'code' ? <Hammer className="h-7 w-7 text-[#a5b4fc]" /> : <Briefcase className="h-7 w-7 text-[#a5b4fc]" />}
              </div>
              <p className="mb-1 text-[10px] font-medium uppercase tracking-wider text-[#818cf8]">
                {activeTab === 'code' ? 'Code mode' : 'Chat mode'}
              </p>
              <h2 className="text-lg font-semibold text-white">
                {activeTab === 'code' ? 'What can I help you build?' : 'What can I help you with?'}
              </h2>
              <p className="mt-2 max-w-md text-sm text-[#8b8b9a]">
                {activeTab === 'code'
                  ? 'Ask me to write code, debug issues, run tests, or refactor your project.'
                  : 'Ask questions, explore ideas, or read files — no writes or shell commands.'}
              </p>
            </>
          )}
        </div>
      ) : (
        /* Message History Render */
        <div className="flex-1 flex flex-col">
          {/* Styled file lists display in Cowork mode */}
          {activeTab === 'cowork' && (
            <div className="mx-auto w-full max-w-3xl px-4 py-6 text-left">
              <div className="flex items-center justify-between border-b border-white/[0.06] pb-2 mb-4">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Files</span>
                </div>
              </div>

              {/* Categorized mock files matching the screenshot */}
              <div className="space-y-4">
                {/* PDFs */}
                <div>
                  <h4 className="text-xs font-semibold text-muted-foreground mb-2">PDFs</h4>
                  <div className="flex flex-wrap gap-2">
                    <span className="bg-red-500/10 text-red-400 border border-red-500/10 text-[11px] px-2 py-1 rounded-md font-medium font-mono">
                      Student Clearance Form _ NUML.pdf
                    </span>
                    <span className="bg-red-500/10 text-red-400 border border-red-500/10 text-[11px] px-2 py-1 rounded-md font-medium font-mono">
                      artical-organization.pdf
                    </span>
                  </div>
                </div>

                {/* Videos & Images */}
                <div>
                  <h4 className="text-xs font-semibold text-muted-foreground mb-2">Videos & Images <span className="font-mono text-[10px] text-muted-foreground/60">(video/)</span></h4>
                  <div className="flex flex-wrap gap-2">
                    {['20260607_061312.mp4', '20260607_061909.mp4', '20260607_093011.jpg', 'output.mp4'].map((file) => (
                      <span key={file} className="bg-pink-500/10 text-pink-400 border border-pink-500/10 text-[11px] px-2 py-1 rounded-md font-medium font-mono">
                        {file}
                      </span>
                    ))}
                  </div>
                </div>

                {/* SuperWhisper */}
                <div>
                  <h4 className="text-xs font-semibold text-muted-foreground mb-2">SuperWhisper <span className="font-mono text-[10px] text-muted-foreground/60">(superwhisper/)</span></h4>
                  <div className="flex flex-wrap gap-2">
                    <span className="bg-indigo-500/10 text-indigo-400 border border-indigo-500/10 text-[11px] px-2 py-1 rounded-md font-medium font-mono">
                      modes/default.json
                    </span>
                    <span className="bg-indigo-500/10 text-indigo-400 border border-indigo-500/10 text-[11px] px-2 py-1 rounded-md font-medium font-mono">
                      settings/settings.json
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Standard Chat Messages rendering */}
          <div className="mx-auto w-full max-w-3xl flex-1 px-4">
            {displayItems.map((item) =>
              isToolOutputItem(item) ? (
                <ToolOutputBlock
                  key={item.id}
                  label={item.label}
                  content={item.content}
                  pending={item.pending}
                />
              ) : (
                <MessageBubble key={item.id} message={item} />
              )
            )}

            {streamText && (
              <MessageBubble
                streaming
                message={{
                  id: 'streaming',
                  role: 'assistant',
                  content: streamText,
                  kind: 'markdown',
                  timestamp: new Date().toISOString(),
                }}
              />
            )}

            {processing && !streamText && (
              <div className="flex items-center gap-2 px-2 py-3 text-xs text-[#8b8b9a]">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#818cf8]" />
                <span>{status || 'Working...'}</span>
              </div>
            )}

            {error && (
              <div className="my-3 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300 text-left">
                {error}
              </div>
            )}
          </div>
        </div>
      )}

      <div ref={bottomRef} />
    </div>
  );
}