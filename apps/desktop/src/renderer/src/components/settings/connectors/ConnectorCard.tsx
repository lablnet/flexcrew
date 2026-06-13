import { Button } from '@lablnet/ui';
import type { ConnectorPreset } from '@flexcrew/core/types/connectors.js';
import {
  Github,
  Gitlab,
  HardDrive,
  Mail,
  BookOpen,
  MessageSquare,
  Video,
  Archive,
  Plug,
  CheckCircle2,
  CheckSquare,
  Kanban,
  Figma,
  Database,
  Bug,
  Search,
  Globe,
  Calendar,
  Table,
  FileText,
  MapPin,
  CreditCard,
  Users,
  Headphones,
  ShoppingBag,
  Zap,
  Box,
  Cloud,
  ListTodo,
  Layers,
  Columns,
} from 'lucide-react';

const iconMap: Record<string, React.ComponentType<{ className?: string }>> = {
  github: Github,
  gitlab: Gitlab,
  'hard-drive': HardDrive,
  mail: Mail,
  'book-open': BookOpen,
  'message-square': MessageSquare,
  video: Video,
  archive: Archive,
  plug: Plug,
  'check-square': CheckSquare,
  kanban: Kanban,
  figma: Figma,
  database: Database,
  bug: Bug,
  search: Search,
  globe: Globe,
  calendar: Calendar,
  table: Table,
  'file-text': FileText,
  'map-pin': MapPin,
  'credit-card': CreditCard,
  users: Users,
  headphones: Headphones,
  'shopping-bag': ShoppingBag,
  zap: Zap,
  box: Box,
  cloud: Cloud,
  'list-todo': ListTodo,
  layers: Layers,
  columns: Columns,
};

export function ConnectorCard({
  preset,
  isInstalled,
  onConnect,
}: {
  preset: ConnectorPreset;
  isInstalled: boolean;
  onConnect: (preset: ConnectorPreset) => void;
}) {
  const Icon = iconMap[preset.icon] ?? Plug;

  return (
    <div className="flex flex-col justify-between rounded-2xl border border-white/10 bg-white/[0.02] p-5 transition hover:border-indigo-500/30 hover:bg-white/[0.04]">
      <div>
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-500/10 text-indigo-400">
              <Icon className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-white">{preset.name}</h3>
              <span className="text-xs text-muted-foreground capitalize">{preset.category}</span>
            </div>
          </div>
          {isInstalled && (
            <span className="flex items-center gap-1 rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-xs font-medium text-emerald-400">
              <CheckCircle2 className="h-3 w-3" />
              Active
            </span>
          )}
        </div>

        <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
          {preset.description}
        </p>

        {preset.capabilities.length > 0 && (
          <div className="mt-3 space-y-1">
            {preset.capabilities.slice(0, 2).map((cap, idx) => (
              <p key={idx} className="text-[11px] text-white/60">
                • {cap}
              </p>
            ))}
          </div>
        )}
      </div>

      <div className="mt-4 pt-3 border-t border-white/5 flex items-center justify-between">
        <span className="text-[11px] text-muted-foreground uppercase font-mono">
          {preset.transport}
        </span>
        <Button
          variant={isInstalled ? 'outline' : 'primary'}
          size="sm"
          onClick={() => onConnect(preset)}
        >
          {isInstalled ? 'Configure' : 'Connect'}
        </Button>
      </div>
    </div>
  );
}

