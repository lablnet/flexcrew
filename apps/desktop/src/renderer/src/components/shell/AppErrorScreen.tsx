interface AppErrorScreenProps {
  message: string;
}

export function AppErrorScreen({ message }: AppErrorScreenProps) {
  return (
    <div className="flex h-full items-center justify-center bg-background p-6">
      <div className="max-w-md text-center">
        <p className="text-sm font-medium text-red-400">Failed to start AgentBuild</p>
        <p className="mt-2 text-xs text-muted-foreground">{message}</p>
      </div>
    </div>
  );
}