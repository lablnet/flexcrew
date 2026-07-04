import { cn } from '@lablnet/ui';

/** Pulsing placeholder block. Decorative: hidden from assistive tech (use a status message beside it). */
export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden="true" className={cn('animate-pulse rounded-lg bg-white/[0.06]', className)} />;
}

/** Placeholder for a list of cards or rows while data loads. */
export function SkeletonList({ rows = 3, rowClassName = 'h-16', label = 'Loading' }: { rows?: number; rowClassName?: string; label?: string }) {
  return (
    <div role="status" aria-label={label} className="space-y-3">
      {Array.from({ length: rows }, (_, i) => <Skeleton key={i} className={cn('w-full', rowClassName)} />)}
      <span className="sr-only">{label}…</span>
    </div>
  );
}
