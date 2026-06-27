import { useState } from 'react';
import { Folder, Plus, Sparkles } from 'lucide-react';
import { Button } from '@lablnet/ui';
import { AppDialog } from '../ui/AppDialog.js';

type Step = 'choose' | 'scratch';

interface CreateProjectDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreateScratch: (name: string, instructions: string) => void;
  onUseExistingFolder: () => void;
}

export function CreateProjectDialog({
  open,
  onOpenChange,
  onCreateScratch,
  onUseExistingFolder,
}: CreateProjectDialogProps) {
  const [step, setStep] = useState<Step>('choose');
  const [name, setName] = useState('');
  const [instructions, setInstructions] = useState('');

  const reset = () => {
    setStep('choose');
    setName('');
    setInstructions('');
  };

  const handleOpenChange = (next: boolean) => {
    if (!next) reset();
    onOpenChange(next);
  };

  const handleScratchCreate = () => {
    if (!name.trim()) return;
    onCreateScratch(name.trim(), instructions.trim());
    handleOpenChange(false);
  };

  const handleExistingFolder = () => {
    onUseExistingFolder();
    handleOpenChange(false);
  };

  const scratch = step === 'scratch';
  return (
    <AppDialog
      open={open}
      onOpenChange={handleOpenChange}
      size="sm"
      title={scratch ? 'Start from scratch' : 'New project'}
      description={scratch ? 'Name your project and add optional instructions for the agent.' : 'Choose how you want to set up your Cowork project.'}
      footer={scratch ? (
        <>
          <Button variant="outline" onClick={() => setStep('choose')}>Back</Button>
          <Button variant="primary" onClick={handleScratchCreate} disabled={!name.trim()}>
            <Plus className="mr-1 h-4 w-4" /> Create project
          </Button>
        </>
      ) : undefined}
    >
      {!scratch ? (
        <div className="space-y-2">
          <button type="button" onClick={() => setStep('scratch')}
            className="flex w-full cursor-pointer items-center gap-3 rounded-xl border border-white/[0.08] bg-white/[0.03] p-3.5 text-left transition hover:bg-white/[0.06]">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand/15"><Sparkles className="h-4 w-4 text-brand-lighter" /></div>
            <div><p className="m-0 text-sm font-medium">Start from scratch</p><p className="m-0 mt-0.5 text-xs text-muted-foreground">New folder with instructions and files</p></div>
          </button>
          <button type="button" onClick={handleExistingFolder}
            className="flex w-full cursor-pointer items-center gap-3 rounded-xl border border-white/[0.08] bg-white/[0.03] p-3.5 text-left transition hover:bg-white/[0.06]">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-500/15"><Folder className="h-4 w-4 text-amber-400" /></div>
            <div><p className="m-0 text-sm font-medium">Use existing folder</p><p className="m-0 mt-0.5 text-xs text-muted-foreground">Point Cowork at a folder on disk</p></div>
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          <div>
            <label className="text-xs font-medium text-muted-foreground">Project name</label>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Q1 Marketing Plan" autoFocus
              className="mt-1.5 w-full rounded-lg border border-white/[0.08] bg-white/[0.04] px-3 py-2.5 text-sm text-white placeholder:text-muted-foreground/50 focus:outline-none focus:ring-1 focus:ring-brand/50" />
          </div>
          <div>
            <label className="text-xs font-medium text-muted-foreground">Instructions (optional)</label>
            <textarea value={instructions} onChange={(e) => setInstructions(e.target.value)} placeholder="What should the agent know about this project?" rows={4}
              className="mt-1.5 w-full resize-none rounded-lg border border-white/[0.08] bg-white/[0.04] px-3 py-2.5 text-sm text-white placeholder:text-muted-foreground/50 focus:outline-none focus:ring-1 focus:ring-brand/50" />
          </div>
        </div>
      )}
    </AppDialog>
  );
}
