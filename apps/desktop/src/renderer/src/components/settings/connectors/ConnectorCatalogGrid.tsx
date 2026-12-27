import { Button } from '@lablnet/ui';
import type { ConnectorCategory, ConnectorPreset } from '@flexcrew/core/types/connectors.js';
import { ConnectorCard } from './ConnectorCard.js';
import { Plus, Search, X } from 'lucide-react';

const categories: Array<{ id: ConnectorCategory | 'all'; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'development', label: 'Developer' },
  { id: 'workspace', label: 'Workspace' },
  { id: 'knowledge', label: 'Knowledge' },
  { id: 'communication', label: 'Communication' },
  { id: 'database', label: 'Databases' },
];

export function ConnectorCatalogGrid({
  catalog,
  searchQuery,
  setSearchQuery,
  activeCategory,
  setActiveCategory,
  installedIds,
  onConnect,
  onAddCustom,
}: {
  catalog: ConnectorPreset[];
  searchQuery: string;
  setSearchQuery: (query: string) => void;
  activeCategory: ConnectorCategory | 'all';
  setActiveCategory: (cat: ConnectorCategory | 'all') => void;
  installedIds: Set<string>;
  onConnect: (preset: ConnectorPreset) => void;
  onAddCustom: () => void;
}) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-white">Connector Catalog</h3>
          <p className="text-xs text-muted-foreground">
            Connect popular apps, services, and cloud tools directly to your AI agent.
          </p>
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-2.5">
          <div className="relative w-56 sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <input
              type="text"
              placeholder="Search connectors..."
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="w-full rounded-xl border border-white/10 bg-surface-sidebar py-1.5 pl-9 pr-8 text-xs text-white placeholder:text-muted-foreground outline-none transition focus:border-indigo-500/50 focus:ring-2 focus:ring-indigo-500/20"
            />
            {searchQuery && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground transition hover:text-white"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>
          <Button variant="outline" size="sm" onClick={onAddCustom} className="gap-1.5 shrink-0">
            <Plus className="h-3.5 w-3.5" />
            Add Custom MCP
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5 pb-1">
        {categories.map(cat => (
          <button
            type="button"
            key={cat.id}
            onClick={() => setActiveCategory(cat.id)}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
              activeCategory === cat.id
                ? 'bg-indigo-500/20 text-indigo-300 border border-indigo-500/30'
                : 'text-muted-foreground hover:bg-white/5 hover:text-white'
            }`}
          >
            {cat.label}
          </button>
        ))}
      </div>

      {catalog.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-white/10 p-10 text-center">
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-white/5 text-muted-foreground">
            <Search className="h-5 w-5" />
          </div>
          <h4 className="mt-3 text-sm font-semibold text-white">No connectors found</h4>
          <p className="mt-1 max-w-sm text-xs text-muted-foreground">
            {searchQuery
              ? `No connectors matched "${searchQuery}". Try a different keyword or add a custom server.`
              : 'No connectors found in this category.'}
          </p>
          {(searchQuery || activeCategory !== 'all') && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setSearchQuery('');
                setActiveCategory('all');
              }}
              className="mt-4 text-xs"
            >
              Reset filters
            </Button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {catalog.map(preset => (
            <ConnectorCard
              key={preset.id}
              preset={preset}
              isInstalled={installedIds.has(preset.id)}
              onConnect={onConnect}
            />
          ))}
        </div>
      )}
    </div>
  );
}
