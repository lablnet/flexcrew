import { useCallback } from 'react';
import type { FlexPilotBarApi } from '../../../../shared/types/flexPilotBar.js';
import { useFlexPilotBar } from '../../hooks/useFlexPilotBar.js';
import { FlexPilotBar } from './FlexPilotBar.js';

/** The Flex Pilot bar's page: the bar, bound to the window's own scoped API. */
export function FlexPilotBarApp({ api }: { api: FlexPilotBarApi }) {
  const pilot = useFlexPilotBar(api);
  // The page's pixel ratio goes with its height: it includes the zoom the height was measured at,
  // which the main process may not have seen yet when the report arrives.
  const onHeight = useCallback((height: number) => void api.resize(height, window.devicePixelRatio), [api]);
  return <FlexPilotBar pilot={pilot} onHeight={onHeight} />;
}
