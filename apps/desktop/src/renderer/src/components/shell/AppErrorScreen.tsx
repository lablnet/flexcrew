interface AppErrorScreenProps {
  message: string;
  onRetry?: () => void;
  onOpenSettings?: () => void;
}

export function AppErrorScreen({ message, onRetry, onOpenSettings }: AppErrorScreenProps) {
  return (
    <div className="flex h-full items-center justify-center bg-background p-6">
      <div className="max-w-md text-center">
        <p className="text-sm font-medium text-red-400">Failed to start FlexCrew</p>
        <p className="mt-2 text-xs text-muted-foreground">{message}</p>
        <div className="mt-5 flex justify-center gap-3">
          {onRetry && <button type="button" onClick={onRetry} className="rounded-lg bg-indigo-600 px-4 py-2 text-sm text-white">Retry startup</button>}
          {onOpenSettings && <button type="button" onClick={onOpenSettings} className="rounded-lg border border-white/10 px-4 py-2 text-sm text-white">Open settings</button>}
        </div>
      </div>
    </div>
  );
}
