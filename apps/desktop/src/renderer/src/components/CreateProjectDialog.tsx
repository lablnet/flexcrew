import { useState } from 'react';
import { Folder, Plus, Sparkles } from 'lucide-react';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@lablnet/ui';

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

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-w-md bg-[#1c1c22] border-white/[0.08] text-white">
        {step === 'choose' ? (
          <>
            <DialogHeader>
              <DialogTitle>New project</DialogTitle>
              <DialogDescription className="text-muted-foreground">
                Choose how you want to set up your Cowork project.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-2 py-1">
              <button
                type="button"
                onClick={() => setStep('scratch')}
                className="flex w-full items-center gap-3 rounded-xl border border-white/[0.08] bg-white/[0.03] p-3.5 text-left transition hover:bg-white/[0.06] cursor-pointer"
              >
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#6366f1]/15 shrink-0">
                  <Sparkles className="h-4 w-4 text-[#a5b4fc]" />
                </div>
                <div>
                  <p className="text-sm font-medium m-0">Start from scratch</p>
                  <p className="text-xs text-muted-foreground m-0 mt-0.5">
                    New folder with instructions and files
                  </p>
                </div>
              </button>
              <button
                type="button"
                onClick={handleExistingFolder}
                className="flex w-full items-center gap-3 rounded-xl border border-white/[0.08] bg-white/[0.03] p-3.5 text-left transition hover:bg-white/[0.06] cursor-pointer"
              >
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-500/15 shrink-0">
                  <Folder className="h-4 w-4 text-amber-400" />
                </div>
                <div>
                  <p className="text-sm font-medium m-0">Use existing folder</p>
                  <p className="text-xs text-muted-foreground m-0 mt-0.5">
                    Point Cowork at a folder on disk
                  </p>
                </div>
              </button>
            </div>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>Start from scratch</DialogTitle>
              <DialogDescription className="text-muted-foreground">
                Name your project and add optional instructions for the agent.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3">
              <div>
                <label className="text-xs font-medium text-muted-foreground">Project name</label>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Q1 Marketing Plan"
                  autoFocus
                  className="mt-1.5 w-full rounded-lg border border-white/[0.08] bg-white/[0.04] px-3 py-2.5 text-sm text-white placeholder:text-muted-foreground/50 focus:outline-none focus:ring-1 focus:ring-[#6366f1]/50"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-muted-foreground">Instructions (optional)</label>
                <textarea
                  value={instructions}
                  onChange={(e) => setInstructions(e.target.value)}
                  placeholder="What should the agent know about this project?"
                  rows={4}
                  className="mt-1.5 w-full rounded-lg border border-white/[0.08] bg-white/[0.04] px-3 py-2.5 text-sm text-white placeholder:text-muted-foreground/50 resize-none focus:outline-none focus:ring-1 focus:ring-[#6366f1]/50"
                />
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setStep('choose')}>Back</Button>
              <Button variant="primary" onClick={handleScratchCreate} disabled={!name.trim()}>
                <Plus className="h-4 w-4 mr-1" /> Create project
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}