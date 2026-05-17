import { useEffect,useRef,type RefObject } from 'react';
import { Download } from 'lucide-react';
import type { CashImport } from '@flexcrew/core/services/finance/analysis.js';
import type { FinanceImportPreview } from '@flexcrew/core/types/finance.js';
import { FinanceImportMapper } from './FinanceImportMapper.js';
import { FINANCE_SAMPLE } from './sample.js';
import { downloadCsv } from '../../lib/download.js';

interface FinanceImportDialogProps {
  preview: FinanceImportPreview;
  importButton: RefObject<HTMLButtonElement | null>;
  onClose(): void;
  onImport(data: CashImport, source: string): void;
}

export function FinanceImportDialog({ preview, importButton, onClose, onImport }: FinanceImportDialogProps) {
  const dialog = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const previousFocus = document.activeElement as HTMLElement | null;
    dialog.current?.querySelector<HTMLElement>('button,select')?.focus();
    return () => previousFocus?.isConnected ? previousFocus.focus() : importButton.current?.focus();
  }, [importButton]);

  return (
    <div className="absolute inset-0 z-40 flex items-center justify-center bg-black/70 p-4" onKeyDown={(event) => {
      if (event.key === 'Escape') { event.preventDefault(); onClose(); }
      if (event.key === 'Tab') {
        const controls = Array.from(dialog.current?.querySelectorAll<HTMLElement>('button:not(:disabled),select,input:not(:disabled),[tabindex="0"]') ?? []);
        const first = controls[0], last = controls.at(-1);
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
      }
    }}>
      <div ref={dialog} role="dialog" aria-modal="true" aria-label="Import Finance data" className="max-h-[90%] w-full max-w-4xl overflow-y-auto rounded-2xl border border-white/10 bg-surface-panel shadow-2xl">
        <FinanceImportMapper preview={preview} onCancel={() => onClose()} onImport={onImport} />
        <div className="px-5 pb-5"><button type="button" className="flex items-center gap-2 text-xs text-zinc-400 hover:text-indigo-300" onClick={() => downloadCsv('finance-template.csv', FINANCE_SAMPLE.split('\n')[0] + '\n')}><Download size={13} />Download a CSV template</button></div>
      </div>
    </div>
  );
}
