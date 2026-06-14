import { FolderGit2, GitBranch, Sparkles } from 'lucide-react';
import {
  CODEBASE_DIAGRAM_PROMPTS,
  DIAGRAM_BLUEPRINTS,
  type DiagramBlueprint,
} from '../../lib/diagramTemplates.js';

interface DiagramEmptyStateProps {
  hasWorkspaceFolder: boolean;
  onApplyBlueprint: (blueprint: DiagramBlueprint) => void;
  onSendPrompt?: (prompt: string) => void;
}

export function DiagramEmptyState({
  hasWorkspaceFolder,
  onApplyBlueprint,
  onSendPrompt,
}: DiagramEmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center w-full max-w-3xl mx-auto px-5 py-7 text-center">
      <div className="mb-3.5 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500/25 to-violet-600/20 ring-1 ring-indigo-400/30">
        <GitBranch className="h-6 w-6 text-indigo-300" />
      </div>
      <h3 className="text-base font-semibold text-white m-0">Start a Mermaid diagram</h3>
      <p className="mt-1.5 mb-5 max-w-md text-xs text-subtle leading-relaxed">
        Describe your architecture, sequence, or database schema in chat — or load a starter blueprint below and edit live.
      </p>

      <div className="w-full text-left mb-5">
        <div className="flex items-center gap-1.5 text-2xs font-semibold uppercase tracking-wider text-indigo-300 mb-2.5">
          <Sparkles className="h-3.5 w-3.5" />
          <span>Starter Blueprints</span>
        </div>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(195px,1fr))] gap-2.5">
          {DIAGRAM_BLUEPRINTS.map((bp) => (
            <button
              key={bp.id}
              type="button"
              onClick={() => onApplyBlueprint(bp)}
              className="flex flex-col items-start gap-1.5 rounded-xl border border-white/[0.08] bg-white/[0.03] hover:bg-indigo-500/10 hover:border-indigo-400/30 p-3 text-left transition cursor-pointer min-w-0"
            >
              <div className="flex w-full flex-wrap items-center justify-between gap-1.5 min-w-0">
                <span className="text-xs font-semibold text-white truncate min-w-0">{bp.title}</span>
                <span className="shrink-0 rounded bg-white/[0.06] px-1.5 py-0.5 text-3xs uppercase tracking-wider text-indigo-300">
                  {bp.diagramType}
                </span>
              </div>
              <span className="text-2xs text-subtle line-clamp-2 w-full">{bp.subtitle}</span>
            </button>
          ))}
        </div>
      </div>

      {onSendPrompt && (
        <div className="w-full text-left">
          <div className="flex items-center gap-1.5 text-2xs font-semibold uppercase tracking-wider text-subtle mb-2.5">
            <FolderGit2 className="h-3.5 w-3.5 text-indigo-400" />
            <span>
              {hasWorkspaceFolder
                ? 'Generate from attached workspace'
                : 'Quick AI diagram prompts'}
            </span>
          </div>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(195px,1fr))] gap-2.5">
            {CODEBASE_DIAGRAM_PROMPTS.map((item) => (
              <button
                key={item.title}
                type="button"
                onClick={() => onSendPrompt(item.prompt)}
                className="flex flex-col items-start gap-1 rounded-xl border border-white/[0.06] bg-white/[0.02] hover:bg-white/[0.05] p-3 text-left transition cursor-pointer min-w-0"
              >
                <span className="text-xs font-medium text-white w-full truncate">{item.title}</span>
                <span className="text-2xs text-subtle line-clamp-2 w-full">{item.prompt}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
