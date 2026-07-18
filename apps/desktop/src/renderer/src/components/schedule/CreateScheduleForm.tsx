import { useEffect, useRef, useState } from 'react';
import { useScheduleAutomationForm } from '../../hooks/useScheduleAutomationForm.js';
import { ScheduleAutomationFields } from './ScheduleAutomationFields.js';
import { Bot, Flame, Hand, PenLine } from 'lucide-react';
import { Button, cn } from '@lablnet/ui';
import { frequencyLabel } from '@flexcrew/core/utils/scheduleFrequency.js';
import type { CoworkProject } from '@flexcrew/core/types/cowork.js';
import type { ScheduledTask, ScheduleFrequency } from '@flexcrew/core/types/schedule.js';
import type { PermissionMode } from '@flexcrew/core/types/agent.js';
import type { ScheduleInput } from '../../../../shared/types/workspace.js';
import { ScheduleRunOutput } from './ScheduleRunOutput.js';

interface CreateScheduleFormProps {
  projects: CoworkProject[];
  activeProjectId?: string;
  projectRoot: string;
  coworkWorkspaceFolder: string | null;
  permissionMode: PermissionMode;
  schedule?: ScheduledTask | null;
  onSave: (input: ScheduleInput) => void | Promise<unknown>;
  onPickFolder: () => void;
  onSetPermissionMode: (mode: PermissionMode) => void;
  onCreateWithAgent: () => void;
  onRun?: (id: string) => void;
  runningScheduleId?: string | null;
}

const FREQUENCIES: ScheduleFrequency[] = [
  'manual',
  'hourly',
  'daily',
  'weekdays',
  'weekly',
  'custom',
];

function emptyFormState(
  activeProjectId: string | undefined,
  coworkWorkspaceFolder: string | null,
  projectRoot: string
) {
  return {
    name: '',
    description: '',
    instruction: '',
    frequency: 'daily' as ScheduleFrequency,
    customCron: '0 9 * * *',
    selectedProjectId: activeProjectId ?? '',
    workDir: coworkWorkspaceFolder ?? projectRoot,
    enabled: true,
  };
}

export function CreateScheduleForm({
  projects,
  activeProjectId,
  projectRoot,
  coworkWorkspaceFolder,
  permissionMode,
  schedule,
  onSave,
  onPickFolder,
  onSetPermissionMode,
  onCreateWithAgent,
  onRun,
  runningScheduleId = null,
}: CreateScheduleFormProps) {
  const isEditing = !!schedule;
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const saveInFlight = useRef(false);
  const [mode, setMode] = useState<'agent' | 'manual'>('manual');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [instruction, setInstruction] = useState('');
  const [frequency, setFrequency] = useState<ScheduleFrequency>('daily');
  const [customCron, setCustomCron] = useState('0 9 * * *');
  const [selectedProjectId, setSelectedProjectId] = useState(activeProjectId ?? '');
  const [workDir, setWorkDir] = useState(coworkWorkspaceFolder ?? projectRoot);
  const [enabled, setEnabled] = useState(true);
  const [formPermission, setFormPermission] = useState<PermissionMode>(permissionMode);
  const automation = useScheduleAutomationForm(schedule?.id);

  useEffect(() => {
    if (schedule) {
      setMode('manual');
      setName(schedule.name);
      setDescription(schedule.description ?? '');
      setInstruction(schedule.prompt);
      setFrequency(schedule.frequency);
      setCustomCron(schedule.cron || '0 9 * * *');
      setSelectedProjectId(schedule.coworkProjectId ?? '');
      setWorkDir(schedule.workDir ?? coworkWorkspaceFolder ?? projectRoot);
      setEnabled(schedule.enabled);
      setFormPermission(schedule.permissionMode ?? permissionMode);
      return;
    }

    const empty = emptyFormState(activeProjectId, coworkWorkspaceFolder, projectRoot);
    setMode('manual');
    setName(empty.name);
    setDescription(empty.description);
    setInstruction(empty.instruction);
    setFrequency(empty.frequency);
    setCustomCron(empty.customCron);
    setSelectedProjectId(empty.selectedProjectId);
    setWorkDir(empty.workDir);
    setEnabled(empty.enabled);
    setFormPermission(permissionMode);
  }, [schedule, activeProjectId, coworkWorkspaceFolder, projectRoot, permissionMode]);

  const handleSave = async () => {
    if (saveInFlight.current || !name.trim() || !instruction.trim() || automation.problem) return;
    saveInFlight.current = true;
    setSaving(true);
    setSaveError('');
    try {
      await onSave({
        id: schedule?.id,
        name: name.trim(),
        description: description.trim() || undefined,
        prompt: instruction.trim(),
        frequency,
        customCron: frequency === 'custom' ? customCron : undefined,
        coworkProjectId: selectedProjectId || activeProjectId,
        workDir,
        permissionMode: formPermission,
        createdWith: schedule?.createdWith ?? 'manual',
        enabled,
        automation: automation.value,
      });
      if (!isEditing) {
        const empty = emptyFormState(activeProjectId, coworkWorkspaceFolder, projectRoot);
        setName(empty.name);
        setDescription(empty.description);
        setInstruction(empty.instruction);
        setFrequency(empty.frequency);
        setCustomCron(empty.customCron);
        setSelectedProjectId(empty.selectedProjectId);
        setWorkDir(empty.workDir);
        setEnabled(empty.enabled);
        automation.reset();
      }
    } catch (cause) {
      setSaveError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      saveInFlight.current = false;
      setSaving(false);
    }
  };

  return (
    <div className="text-white">
      {!isEditing && (
        <div className="flex gap-1 p-1 rounded-xl bg-white/[0.04] border border-white/[0.06]">
          <button
            type="button"
            disabled={saving}
            onClick={() => setMode('manual')}
            className={cn(
              'flex flex-1 items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-medium border-0 cursor-pointer transition',
              mode === 'manual'
                ? 'bg-brand/20 text-brand-lighter'
                : 'text-muted-foreground hover:text-white'
            )}
          >
            <PenLine className="h-3.5 w-3.5" /> Manual
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => setMode('agent')}
            className={cn(
              'flex flex-1 items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-medium border-0 cursor-pointer transition',
              mode === 'agent'
                ? 'bg-brand/20 text-brand-lighter'
                : 'text-muted-foreground hover:text-white'
            )}
          >
            <Bot className="h-3.5 w-3.5" /> With Agent
          </button>
        </div>
      )}

      {mode === 'agent' && !isEditing ? (
        <div className="text-center py-8 space-y-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand/15 mx-auto">
            <Bot className="h-6 w-6 text-brand-light" />
          </div>
          <p className="text-sm text-muted-foreground m-0 max-w-xs mx-auto">
            Describe the schedule in chat and the agent will set it up for you.
          </p>
          <Button variant="primary" size="sm" onClick={onCreateWithAgent}>
            Open chat to create
          </Button>
        </div>
      ) : (
        <fieldset
          disabled={saving}
          aria-busy={saving}
          className={cn('space-y-3 border-0 p-0 m-0 min-w-0', !isEditing && 'mt-4')}
        >
          <div>
            <label className="text-xs font-medium text-muted-foreground">Name</label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Weekly status report"
              className="mt-1.5 w-full rounded-lg border border-white/[0.08] bg-white/[0.04] px-3 py-2.5 text-sm text-white placeholder:text-muted-foreground/50 focus:outline-none focus:ring-1 focus:ring-brand/50"
            />
          </div>
          <div>
            <label className="text-xs font-medium text-muted-foreground">
              Description (optional)
            </label>
            <input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What does this schedule do?"
              className="mt-1.5 w-full rounded-lg border border-white/[0.08] bg-white/[0.04] px-3 py-2.5 text-sm text-white placeholder:text-muted-foreground/50 focus:outline-none"
            />
          </div>
          <div>
            <label className="text-xs font-medium text-muted-foreground">Instruction</label>
            <textarea
              value={instruction}
              onChange={(e) => setInstruction(e.target.value)}
              placeholder="What should the agent do when this runs?"
              rows={3}
              className="mt-1.5 w-full rounded-lg border border-white/[0.08] bg-white/[0.04] px-3 py-2.5 text-sm text-white placeholder:text-muted-foreground/50 resize-none focus:outline-none focus:ring-1 focus:ring-brand/50"
            />
          </div>

          <div>
            <label className="text-xs font-medium text-muted-foreground">Frequency</label>
            <select
              value={frequency}
              onChange={(e) => setFrequency(e.target.value as ScheduleFrequency)}
              className="mt-1.5 w-full rounded-lg border border-white/[0.08] bg-white/[0.04] px-3 py-2.5 text-sm text-white focus:outline-none"
            >
              {FREQUENCIES.map((f) => (
                <option key={f} value={f}>
                  {frequencyLabel(f)}
                </option>
              ))}
            </select>
          </div>

          {frequency === 'custom' && (
            <div>
              <label className="text-xs font-medium text-muted-foreground">Cron expression</label>
              <input
                value={customCron}
                onChange={(e) => setCustomCron(e.target.value)}
                placeholder="0 9 * * 1-5"
                className="mt-1.5 w-full rounded-lg border border-white/[0.08] bg-white/[0.04] px-3 py-2.5 text-sm font-mono text-white focus:outline-none"
              />
            </div>
          )}

          <div>
            <label className="text-xs font-medium text-muted-foreground">Work in project</label>
            <select
              value={selectedProjectId}
              onChange={(e) => setSelectedProjectId(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-white/[0.08] bg-white/[0.04] px-3 py-2.5 text-sm text-white focus:outline-none"
            >
              <option value="">Current project / folder</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => {
                onPickFolder();
                setWorkDir(coworkWorkspaceFolder ?? projectRoot);
              }}
              className="mt-2 text-xs text-brand-light hover:underline bg-transparent border-0 cursor-pointer p-0"
            >
              Choose different folder
            </button>
            <p className="text-2xs text-muted-foreground mt-1 m-0 truncate">{workDir}</p>
          </div>

          <div>
            <label className="text-xs font-medium text-muted-foreground">Permissions</label>
            <div className="mt-1.5 flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setFormPermission('ask');
                  onSetPermissionMode('ask');
                }}
                className={cn(
                  'flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-2.5 text-xs border border-white/[0.06] cursor-pointer transition',
                  formPermission === 'ask'
                    ? 'bg-white/[0.08] text-white'
                    : 'bg-white/[0.02] text-muted-foreground hover:text-white'
                )}
              >
                <Hand className="h-3.5 w-3.5" /> Ask first
              </button>
              <button
                type="button"
                onClick={() => {
                  setFormPermission('act');
                  onSetPermissionMode('act');
                }}
                className={cn(
                  'flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-2.5 text-xs border border-white/[0.06] cursor-pointer transition',
                  formPermission === 'act'
                    ? 'bg-white/[0.08] text-white'
                    : 'bg-white/[0.02] text-muted-foreground hover:text-white'
                )}
              >
                <Flame className="h-3.5 w-3.5" /> Act freely
              </button>
            </div>
          </div>

          <ScheduleAutomationFields automation={automation} />

          {isEditing && schedule && (
            <div className="space-y-2">
              <label className="text-xs font-medium text-muted-foreground">Last run output</label>
              <ScheduleRunOutput schedule={schedule} />
              {onRun && (
                <Button
                  variant="outline"
                  size="sm"
                  className="w-full"
                  disabled={
                    runningScheduleId === schedule.id || schedule.lastRunStatus === 'running'
                  }
                  onClick={() => onRun(schedule.id)}
                >
                  Run now
                </Button>
              )}
            </div>
          )}

          <label className="flex items-center gap-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
              className="rounded border-white/[0.2] bg-white/[0.04] text-brand focus:ring-brand/50"
            />
            <span className="text-xs text-muted-foreground">
              Enabled — run on schedule when not manual
            </span>
          </label>

          {saveError && (
            <p role="alert" className="text-xs text-red-300 break-words">
              {saveError}
            </p>
          )}
          <Button
            variant="primary"
            className="w-full mt-2"
            size="sm"
            onClick={() => void handleSave()}
            disabled={!name.trim() || !instruction.trim()}
          >
            {saving ? 'Saving…' : isEditing ? 'Save changes' : 'Save schedule'}
          </Button>
        </fieldset>
      )}
    </div>
  );
}
