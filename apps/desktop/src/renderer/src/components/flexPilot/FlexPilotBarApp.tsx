import { useCallback } from 'react';
import type { FlexPilotBarApi } from '../../../../shared/types/flexPilotBar.js';
import { useFlexPilotBar } from '../../hooks/useFlexPilotBar.js';
import { FlexPilotBar } from './FlexPilotBar.js';

/** The Flex Pilot bar's page: the bar, bound to the window's own scoped API. */
export function FlexPilotBarApp({ api }: { api: FlexPilotBarApi }) {
  const pilot = useFlexPilotBar(api);
  const onHeight = useCallback((height: number) => void api.resize(height), [api]);
  return <FlexPilotBar pilot={pilot} onHeight={onHeight} />;
}
