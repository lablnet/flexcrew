import { allProviderCatalog } from '@flexcrew/core/services/settings/types.js';
import { useModelPicker } from '../../hooks/useModelPicker.js';
import { SearchableSelect } from './SearchableSelect.js';
import { useEffortPicker } from '../../hooks/useEffortPicker.js';

/** One provider credential unlocks its discovered models throughout the workspace. */
export function ModelPicker({ model, disabled }: { model?: string; disabled?: boolean }) {
  const {
    settings,
    groups,
    providerId,
    group,
    modelId,
    busy,
    blocked,
    modelOpen,
    setModelOpen,
    error,
    switchModel,
    selectProvider,
  } = useModelPicker(model, disabled);
  const effort = useEffortPicker(`${providerId}:${modelId}`);

  // Provider, model and effort stay on one line; when the chat is narrow their names are cut with an ellipsis (each has a tooltip).
  return <div className="relative flex w-fit min-w-0 max-w-full items-center rounded-xl bg-white/[0.04] px-0.5">
    <SearchableSelect label="Provider" placeholder={settings?.providers.length ? 'Choose provider' : 'Set up provider'} value={providerId}
      disabled={blocked || !groups.length} loading={busy}
      options={groups.map(item => ({ value: item.id, label: allProviderCatalog.find(p => p.id === item.id)!.name,
        description: `${item.models.length} enabled model${item.models.length === 1 ? '' : 's'}`, disabled: !item.models.length }))}
      onSelect={value => void selectProvider(value)} />
    <span aria-hidden="true" className="shrink-0 text-subtle-dim">/</span>
    <SearchableSelect label="Model" placeholder="Choose model" value={modelId} disabled={blocked || !group?.models.length}
      open={modelOpen} onOpenChange={setModelOpen}
      options={group?.models.map(item => ({ value: item.id, label: item.name, description: item.id === item.name ? undefined : item.id })) ?? []}
      onSelect={value => void switchModel(providerId, value)} />
    {effort.menu && <>
      <span aria-hidden="true" className="shrink-0 text-subtle-dim">/</span>
      <SearchableSelect label="Effort" placeholder="Effort" value={effort.menu.value} disabled={blocked || effort.busy} loading={effort.busy}
        options={effort.menu.options} onSelect={value => void effort.choose(value)} />
    </>}
    {(error || effort.error) && <p role="alert" className="absolute right-0 top-full z-30 mt-2 w-64 rounded-lg border border-white/10 bg-surface-sidebar p-3 text-xs text-rose-300">{error || effort.error}</p>}
  </div>;
}
