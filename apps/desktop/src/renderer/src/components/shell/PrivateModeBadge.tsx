import { ShieldCheck } from 'lucide-react';
import { Button } from '@lablnet/ui';
import { AppDialog, RailButton } from '@flexcrew/ui';
import { usePrivateModeBadge } from '../../hooks/usePrivacySettings.js';

/** Always-visible private mode indicator; click for a one-step way to turn it off. */
export function PrivateModeBadge({ expanded }: { expanded: boolean }) {
  const state = usePrivateModeBadge();
  if (!state.label) return null;
  return <>
    <RailButton expanded={expanded} icon={ShieldCheck} label={state.label} active onClick={state.open} />
    <AppDialog open={state.confirming} onOpenChange={open => { if (!open) state.close(); }} size="md" icon={ShieldCheck} title={state.label}
      description="FlexCrew is using only your local model."
      footerStart={<Button variant="outline" disabled={state.busy} onClick={state.openSettings}>Privacy settings</Button>}
      footer={<>
        <Button variant="outline" disabled={state.busy} onClick={state.close}>Keep private</Button>
        <Button variant="primary" disabled={state.busy} onClick={() => void state.turnOff()}>{state.busy ? 'Restarting…' : 'Turn off & restart'}</Button>
      </>}>
      <div className="space-y-2 text-sm text-subtle-light">
        <p className="m-0">Turning private mode off restarts FlexCrew and re-enables cloud models, connectors and browser internet. Finish running work first.</p>
        {state.error && <p role="alert" className="m-0 text-rose-300">{state.error}</p>}
      </div>
    </AppDialog>
  </>;
}
