import { useState } from 'react';
import { Bot, PenLine, Clock, Hand, Flame, Trash2 } from 'lucide-react';
import { Button, cn } from '@lablnet/ui';
import { frequencyLabel } from '@agentbuild/core/utils/scheduleFrequency.js';
import type { CoworkProject } from '@agentbuild/core/types/cowork.js';
import type { ScheduledTask, ScheduleFrequency } from '@agentbuild/core/types/schedule.js';
import type { PermissionMode } from '@agentbuild/core/types/agent.js';
import type { ScheduleInput } from '../../../../shared/types/workspace.js';

interface SchedulePanelProps {
  schedules: ScheduledTask[];
  projects: CoworkProject[];
  activeProjectId?: string;
  projectRoot: string;
  coworkWorkspaceFolder: string | null;
  permissionMode: PermissionMode;
  onSave: (input: ScheduleInput) => void;
  onDelete: (id: string) => void;
  onPickFolder: () => void;
  onSetPermissionMode: (mode: PermissionMode) => void;
  onCreateWithAgent: () => void;
}

const FREQUENCIES: ScheduleFrequency[] = ['manual', 'hourly', 'daily', 'weekdays', 'weekly', 'custom'];

export function SchedulePanel({
  schedules,
  projects,
  activeProjectId,
  projectRoot,
  coworkWorkspaceFolder,
  permissionMode,
  onSave,
  onDelete,
  onPickFolder,
  onSetPermissionMode,
  onCreateWithAgent,
}: SchedulePanelProps) {
  const [mode, setMode] = useState<'agent' | 'manual'>('manual');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [instruction, setInstruction] = useState('');
  const [frequency, setFrequency] = useState<ScheduleFrequency>('daily');
  const [customCron, setCustomCron] = useState('0 9 * * *');
  const [selectedProjectId, setSelectedProjectId] = useState(activeProjectId ?? '');
  const [workDir, setWorkDir] = useState(coworkWorkspaceFolder ?? projectRoot);

  const recentProjects = projects.slice(0, 5);

  const handleSave = () => {
    if (!name.trim() || !instruction.trim()) return;
    onSave({
      name: name.trim(),
      description: description.trim() || undefined,
      prompt: instruction.trim(),
      frequency,
      customCron: frequency === 'custom' ? customCron : undefined,
      coworkProjectId: selectedProjectId || activeProjectId,
      workDir,
      permissionMode,
      createdWith: 'manual',
    });
    setName('');
    setDescription('');
    setInstruction('');
  };

  return (
    <div className="flex flex-col h-full min-h-0 text-white">
      <div className="p-4 border-b border-white/[0.06]">
        <h3 className="text-sm font-semibold m-0">Scheduled tasks</h3>
        <p className="text-[11px] text-muted-foreground mt-1 m-0">{schedules.length} saved</p>
      </div>

      <div className="p-3 flex gap-1 border-b border-white/[0.06]">
        <button
          type="button"
          onClick={() => setMode('agent')}
          className={cn(
            'flex flex-1 items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-medium border-0 cursor-pointer transition',
            mode === 'agent' ? 'bg-[#6366f1]/20 text-[#a5b4fc]' : 'bg-white/[0.03] text-muted-foreground hover:text-white'
          )}
        >
          <Bot className="h-3.5 w-3.5" /> Create with Agent
        </button>
        <button
          type="button"
          onClick={() => setMode('manual')}
          className={cn(
            'flex flex-1 items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-medium border-0 cursor-pointer transition',
            mode === 'manual' ? 'bg-[#6366f1]/20 text-[#a5b4fc]' : 'bg-white/[0.03] text-muted-foreground hover:text-white'
          )}
        >
          <PenLine className="h-3.5 w-3.5" /> Manually
        </button>
      </div>

      <div className="flex-1 overflow-y-auto min-h-0 p-3 space-y-3">
        {mode === 'agent' ? (
          <div className="text-center py-8 space-y-3">
            <Bot className="h-8 w-8 text-[#818cf8] mx-auto" />
            <p className="text-xs text-muted-foreground m-0">
              Describe the schedule in chat and the agent will set it up for you.
            </p>
            <Button variant="primary" size="sm" onClick={onCreateWithAgent}>
              Open chat to create
            </Button>
          </div>
        ) : (
          <>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Name"
              className="w-full rounded-lg bg-white/[0.04] border border-white/[0.08] px-3 py-2 text-xs text-white placeholder:text-muted-foreground/60 focus:outline-none"
            />
            <input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Description (optional)"
              className="w-full rounded-lg bg-white/[0.04] border border-white/[0.08] px-3 py-2 text-xs text-white placeholder:text-muted-foreground/60 focus:outline-none"
            />
            <textarea
              value={instruction}
              onChange={(e) => setInstruction(e.target.value)}
              placeholder="Instruction — what should the agent do?"
              rows={3}
              className="w-full rounded-lg bg-white/[0.04] border border-white/[0.08] px-3 py-2 text-xs text-white placeholder:text-muted-foreground/60 resize-none focus:outline-none"
            />

            <div>
              <label className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Frequency</label>
              <select
                value={frequency}
                onChange={(e) => setFrequency(e.target.value as ScheduleFrequency)}
                className="mt-1 w-full rounded-lg bg-white/[0.04] border border-white/[0.08] px-3 py-2 text-xs text-white focus:outline-none"
              >
                {FREQUENCIES.map((f) => (
                  <option key={f} value={f}>{frequencyLabel(f)}</option>
                ))}
              </select>
            </div>

            {frequency === 'custom' && (
              <input
                value={customCron}
                onChange={(e) => setCustomCron(e.target.value)}
                placeholder="Cron expression (e.g. 0 9 * * 1-5)"
                className="w-full rounded-lg bg-white/[0.04] border border-white/[0.08] px-3 py-2 text-xs font-mono text-white focus:outline-none"
              />
            )}

            <div>
              <label className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Work in project</label>
              <select
                value={selectedProjectId}
                onChange={(e) => setSelectedProjectId(e.target.value)}
                className="mt-1 w-full rounded-lg bg-white/[0.04] border border-white/[0.08] px-3 py-2 text-xs text-white focus:outline-none"
              >
                <option value="">Current project / folder</option>
                {recentProjects.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => { onPickFolder(); setWorkDir(coworkWorkspaceFolder ?? projectRoot); }}
                className="mt-1.5 text-[10px] text-[#818cf8] hover:underline bg-transparent border-0 cursor-pointer p-0"
              >
                Choose different folder
              </button>
              <p className="text-[10px] text-muted-foreground mt-1 m-0 truncate">{workDir}</p>
            </div>

            <div>
              <label className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Permissions</label>
              <div className="mt-1.5 flex gap-2">
                <button
                  type="button"
                  onClick={() => onSetPermissionMode('ask')}
                  className={cn(
                    'flex flex-1 items-center gap-1.5 rounded-lg px-2.5 py-2 text-[10px] border-0 cursor-pointer transition',
                    permissionMode === 'ask' ? 'bg-white/[0.08] text-white' : 'bg-white/[0.03] text-muted-foreground'
                  )}
                >
                  <Hand className="h-3 w-3" /> Ask before acting
                </button>
                <button
                  type="button"
                  onClick={() => onSetPermissionMode('act')}
                  className={cn(
                    'flex flex-1 items-center gap-1.5 rounded-lg px-2.5 py-2 text-[10px] border-0 cursor-pointer transition',
                    permissionMode === 'act' ? 'bg-white/[0.08] text-white' : 'bg-white/[0.03] text-muted-foreground'
                  )}
                >
                  <Flame className="h-3 w-3" /> Act without asking
                </button>
              </div>
            </div>

            <Button variant="primary" className="w-full" size="sm" onClick={handleSave}>
              Save schedule
            </Button>
          </>
        )}

        {schedules.length > 0 && (
          <div className="pt-2 border-t border-white/[0.06] space-y-1">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-2">Saved</p>
            {schedules.map((s) => (
              <div key={s.id} className="flex items-center gap-2 rounded-lg bg-white/[0.03] px-3 py-2">
                <Clock className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium truncate m-0">{s.name}</p>
                  <p className="text-[10px] text-muted-foreground m-0">{frequencyLabel(s.frequency)}</p>
                </div>
                <button
                  type="button"
                  onClick={() => onDelete(s.id)}
                  className="p-1 rounded hover:bg-red-500/10 text-muted-foreground hover:text-red-400 bg-transparent border-0 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}