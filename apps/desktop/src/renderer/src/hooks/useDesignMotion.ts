import { useMemo, useSyncExternalStore } from 'react';
import type { DesignElement } from '@flexcrew/core/types/design.js';
import { buildAnimationCss } from '@flexcrew/core/services/design/designMotion.js';
import { designAnimationsOn } from '../lib/designPrefs.js';

/** Canvas animation toggle plus the keyframe CSS for the visible artboard's elements. */
export function useDesignMotion(elements: DesignElement[] | undefined) {
  const enabled = useSyncExternalStore(designAnimationsOn.subscribe, designAnimationsOn.get);
  const css = useMemo(
    () => (enabled && elements ? elements.filter((e) => e.visible !== false).map(buildAnimationCss).join('') : ''),
    [enabled, elements],
  );
  return { enabled, setEnabled: designAnimationsOn.set, css };
}
