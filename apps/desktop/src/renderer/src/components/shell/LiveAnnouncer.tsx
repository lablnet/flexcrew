/** A visually hidden live region: screen readers read `message` politely when it changes. */
export function LiveAnnouncer({ message }: { message: string }) {
  return <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">{message}</div>;
}
