import { Camera, Crop } from 'lucide-react';
import { Button } from '@lablnet/ui';
import { AppDialog } from '@flexcrew/ui';
import type { CaptureSource } from '../../../../../shared/types/capture.js';
import type { ScreenshotController } from '../../../hooks/useScreenshotCapture.js';
import { SCREEN_RECORDING_EXPLANATION, groupCaptureSources } from '../../../lib/screenshot.js';

function SourceGrid({ title, sources, disabled, onPick }: { title: string; sources: CaptureSource[]; disabled: boolean; onPick: (id: string) => void }) {
  if (sources.length === 0) return null;
  return (
    <section className="mt-4">
      <h4 className="m-0 mb-2 text-xs font-medium text-subtle">{title}</h4>
      <div className="grid grid-cols-3 gap-2">
        {sources.map(source => (
          <button key={source.id} type="button" disabled={disabled} onClick={() => onPick(source.id)} title={source.name}
            className="cursor-pointer rounded-lg border border-white/10 bg-white/[0.03] p-1.5 text-left transition hover:border-white/25 hover:bg-white/[0.06] disabled:cursor-default disabled:opacity-50">
            <img src={source.thumbnailDataUrl} alt="" className="aspect-[16/10] w-full rounded object-cover" />
            <span className="mt-1 block truncate text-2xs text-subtle-light">{source.name}</span>
          </button>
        ))}
      </div>
    </section>
  );
}

/** Picker for a screenshot: drag an area, or choose a screen or window. Logic is in `useScreenshotCapture`. */
export function ScreenshotDialog({ screenshot }: { screenshot: ScreenshotController }) {
  const { state } = screenshot;
  if (state.phase === 'closed') return null;
  const grouped = state.phase === 'choosing' ? groupCaptureSources(state.sources) : null;
  return (
    <AppDialog
      open
      onOpenChange={open => { if (!open) screenshot.close(); }}
      icon={Camera}
      title="Take a screenshot"
      description={state.phase === 'permission' ? 'FlexCrew needs permission first' : 'The picture is attached to your message. Nothing is sent until you press Enter.'}
      size="lg"
      footer={state.phase === 'permission'
        ? <><Button variant="outline" onClick={screenshot.close}>Not now</Button><Button variant="primary" onClick={screenshot.openPermissionSettings}>Open System Settings</Button></>
        : <Button variant="outline" onClick={screenshot.close}>Cancel</Button>}
    >
      {state.phase === 'loading' && <p className="m-0 text-sm text-subtle">Looking for screens and windows…</p>}
      {state.phase === 'permission' && <p className="m-0 text-sm leading-relaxed text-subtle-light">{SCREEN_RECORDING_EXPLANATION}</p>}
      {state.phase === 'choosing' && grouped && (
        <div>
          <button type="button" disabled={state.busy} onClick={screenshot.captureArea}
            className="flex w-full cursor-pointer items-center gap-3 rounded-lg border border-white/10 bg-white/[0.03] px-4 py-3 text-left transition hover:border-white/25 hover:bg-white/[0.06] disabled:cursor-default disabled:opacity-50">
            <Crop className="h-4 w-4 shrink-0 text-indigo-300" />
            <span>
              <span className="block text-sm font-medium text-white">Select an area</span>
              <span className="block text-xs text-subtle">Drag over the part of the screen you want. Press Esc to cancel.</span>
            </span>
          </button>
          {state.error && <p role="alert" className="mb-0 mt-3 text-xs text-amber-300">{state.error}</p>}
          <div className="max-h-[46vh] overflow-y-auto pr-1">
            <SourceGrid title="Screens" sources={grouped.screens} disabled={state.busy} onPick={screenshot.captureSource} />
            <SourceGrid title="Windows" sources={grouped.windows} disabled={state.busy} onPick={screenshot.captureSource} />
          </div>
        </div>
      )}
    </AppDialog>
  );
}
