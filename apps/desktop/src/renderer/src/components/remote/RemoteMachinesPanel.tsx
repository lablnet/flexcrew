import { useRemoteMachines } from '../../hooks/useRemoteMachines.js';
import { RemoteMachinesDialog } from './RemoteMachinesDialog.js';

/** The dialog with its state, placed inside the terminal provider so a shell can be opened in the chat's terminal. */
export function RemoteMachinesPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const machines = useRemoteMachines(open, onClose);
  return <RemoteMachinesDialog open={open} machines={machines} onClose={onClose} />;
}
