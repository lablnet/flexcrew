import { KeyRound, ShieldCheck, TrendingUp } from 'lucide-react';
import type { SettingsSnapshot } from '@flexcrew/core/services/settings/types.js';
import { useMarketDataSettings } from '../../hooks/useMarketDataSettings.js';
import { MARKET_PROVIDER_OPTIONS } from '../../lib/marketSettingsView.js';
import { SettingsSwitch } from './ModelList.js';
import { settingsInputClass } from './ProviderSettings.js';
import { ChoiceCards, HelpNote, SettingsCard, SettingsPageHeader, SettingsRow, SettingsSaveBar } from './SettingsCard.js';

interface MarketDataSettingsProps {
  snapshot: SettingsSnapshot;
  disabled?: boolean;
  onSaved: (snapshot: SettingsSnapshot) => void;
  onDirty: (dirty: boolean) => void;
}

/**
 * Settings → Market data: live prices and exchange rates for Finance.
 * Purely presentational; state and IPC live in `useMarketDataSettings`.
 */
export function MarketDataSettings({ snapshot, disabled, onSaved, onDirty }: MarketDataSettingsProps) {
  const vm = useMarketDataSettings({ snapshot, onSaved, onDirty });
  const locked = vm.busy || disabled;

  return (
    <div className="space-y-6">
      <SettingsPageHeader icon={TrendingUp} title="Market data">
        Live prices and exchange rates for the Finance portfolio and the Finance agent.
      </SettingsPageHeader>

      <HelpNote>
        <p className="m-0 mb-2 font-medium text-white">What gets sent</p>
        <p className="m-0">
          Only the ticker symbols and currencies Finance needs, and only to the services below. Your transactions, amounts and
          workspace names never leave this computer. Exchange rates come from Frankfurter, which is free and needs no key.
          Prices may be end-of-day, and nothing here is investment advice.
        </p>
      </HelpNote>

      <fieldset disabled={locked} className="m-0 min-w-0 space-y-6 border-0 p-0">
        <SettingsCard icon={ShieldCheck} title="Turn on market data">
          <SettingsRow label="Use live market data" description="When off, Finance makes no requests to market data services and the Portfolio tab shows saved holdings without prices.">
            <SettingsSwitch checked={!!vm.draft.marketDataEnabled} disabled={locked} label="Use live market data" onChange={(checked) => vm.update('marketDataEnabled', checked)} />
          </SettingsRow>
        </SettingsCard>

        <SettingsCard icon={KeyRound} title="Where prices come from" description="Each price service needs your own free or paid API key from its website. The terms of your plan apply.">
          <div className="space-y-4 p-5">
            <ChoiceCards name="Price provider" value={vm.draft.marketPriceProvider} options={MARKET_PROVIDER_OPTIONS} disabled={locked} onChange={vm.setProvider} />
            {vm.needsKey && (
              <label className="block space-y-2 text-sm text-white">
                <span>API key</span>
                <input type="password" autoComplete="off" spellCheck={false} className={settingsInputClass} value={vm.apiKey} placeholder={vm.hasSavedKey ? 'Saved. Enter a new key to replace it' : 'Paste your API key'} onChange={(event) => vm.setApiKey(event.target.value)} />
                <span className="block text-xs text-muted-foreground">{vm.keyStatus}</span>
              </label>
            )}
            {vm.needsKey && vm.hasSavedKey && (
              <label className="flex gap-2 text-xs text-muted-foreground">
                <input type="checkbox" checked={vm.removeKey} onChange={(event) => vm.setRemoveKey(event.target.checked)} />
                Remove the saved key
              </label>
            )}
          </div>
        </SettingsCard>
      </fieldset>

      <SettingsSaveBar changed={vm.changed} busy={vm.busy} disabled={disabled} saved={vm.saved} error={vm.error} savedText="Market data settings saved." onSave={() => void vm.save()} />
    </div>
  );
}
