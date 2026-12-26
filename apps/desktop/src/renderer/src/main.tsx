import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.js';
// Importing the controller applies the persisted theme before first paint.
import { themeController } from '@flexcrew/ui';
themeController.setWindowBackgroundHandler((hex) =>
  (window.agentApi as unknown as { setWindowBackground?: (c: string) => Promise<void> })?.setWindowBackground?.(hex),
);
import './lib/displayController.js';
// Applies the accessibility choices (font, motion, contrast, ...) before first paint, after the theme.
import './lib/accessibility/accessibilityController.js';
// Reading fonts for Settings → Accessibility, bundled so they work offline (SIL Open Font License).
import '@fontsource/atkinson-hyperlegible-next/400.css';
import '@fontsource/atkinson-hyperlegible-next/500.css';
import '@fontsource/atkinson-hyperlegible-next/600.css';
import '@fontsource/atkinson-hyperlegible-next/700.css';
import '@fontsource/opendyslexic/400.css';
import '@fontsource/opendyslexic/700.css';
// Monaco's workers must be configured before any editor is created.
import './lib/monacoEnvironment.js';
import './index.css';

// Only macOS uses the hidden title bar, so only it needs app-drawn drag regions.
if (navigator.userAgent.includes('Mac')) document.documentElement.dataset.platform = 'mac';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <div className="relative h-full">
      <div className="app-drag-strip" aria-hidden="true" />
      <App />
    </div>
  </StrictMode>
);
