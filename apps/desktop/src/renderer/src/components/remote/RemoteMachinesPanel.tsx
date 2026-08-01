import { useRemoteMachines } from '../../hooks/useRemoteMachines.js';
import { RemoteMachinesDialog } from './RemoteMachinesDialog.js';

/** The dialog with its state, placed inside the terminal provider so a shell can be opened in the chat's terminal. */
export function RemoteMachinesPanel({ open, onClose, startChat }: { open: boolean; onClose: () => void; startChat: (id: string, folder: string) => Promise<void> }) {
  const machines = useRemoteMachines(open, onClose, startChat);
  return <RemoteMachinesDialog open={open} machines={machines} onClose={onClose} />;
}
