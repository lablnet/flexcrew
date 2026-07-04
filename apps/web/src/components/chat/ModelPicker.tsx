import type { ModelChoice } from '../../hooks/useModelChoice.js';
import { providerInfo } from '../../lib/models.js';
import type { ProviderId } from '../../lib/types.js';

const control = 'rounded-md border border-white/10 bg-surface-input px-2 py-1 text-xs text-white outline-none focus:border-brand';

/** Provider + model selector limited to providers the user has configured. */
export function ModelPicker({ choice }: { choice: ModelChoice }) {
  const { model, setModel, available } = choice;
  if (!model) return null;
  const index = model.indexOf(':');
  const provider = model.slice(0, index) as ProviderId;
  const name = model.slice(index + 1);
  const info = providerInfo(provider);

  return (
    <div className="flex items-center gap-1.5">
      <select aria-label="Provider" className={control} value={provider} onChange={(event) => {
        const next = providerInfo(event.target.value as ProviderId);
        setModel(`${next.id}:${next.models[0] ?? ''}`);
      }}>
        {available.map((entry) => <option key={entry.id} value={entry.id}>{entry.label}</option>)}
      </select>
      {info.models.length ? (
        <select aria-label="Model" className={control} value={name} onChange={(event) => setModel(`${provider}:${event.target.value}`)}>
          {!info.models.includes(name) && <option value={name}>{name}</option>}
          {info.models.map((entry) => <option key={entry} value={entry}>{entry}</option>)}
        </select>
      ) : (
        <input aria-label="Model name" className={`${control} w-36`} placeholder="model name" value={name} onChange={(event) => setModel(`${provider}:${event.target.value}`)} />
      )}
    </div>
  );
}
