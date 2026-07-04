import { createPersistedFlag } from './persistedFlag.js';

/** Whether element animations play on the design canvas. Remembered across launches. */
export const designAnimationsOn = createPersistedFlag('flexcrew.design.animations.v1', true);
