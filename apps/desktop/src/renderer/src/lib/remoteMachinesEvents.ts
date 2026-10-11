/**
 * Tells views that list the saved machines (the Server chat's machine picker) that the list changed in
 * the Remote machines dialog, so they read it again.
 */
const bus = new EventTarget();
const EVENT = 'flexcrew:remote-machines-changed';

export function notifyRemoteMachinesChanged(): void {
  bus.dispatchEvent(new Event(EVENT));
}

export function subscribeRemoteMachinesChanged(handler: () => void): () => void {
  bus.addEventListener(EVENT, handler);
  return () => bus.removeEventListener(EVENT, handler);
}
