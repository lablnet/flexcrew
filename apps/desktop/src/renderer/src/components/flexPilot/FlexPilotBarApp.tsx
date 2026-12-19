import { useCallback } from 'react';
import type { FlexPilotBarApi } from '../../../../shared/types/flexPilotBar.js';
import { useFlexPilotBar } from '../../hooks/useFlexPilotBar.js';
import { FlexPilotBar } from './FlexPilotBar.js';

/** The Flex Pilot bar's page: the bar, bound to the window's own scoped API. */
export function FlexPilotBarApp({ api }: { api: FlexPilotBarApi }) {
  const pilot = useFlexPilotBar(api);
  // The page's own zoom goes with its height: it is the zoom the height was measured at, which
  // the main process may not have seen yet when the report arrives.
  const onHeight = useCallback((height: number) => void api.resize(height, window.outerWidth / Math.max(1, window.innerWidth)), [api]);
  return <FlexPilotBar pilot={pilot} onHeight={onHeight} />;
}
