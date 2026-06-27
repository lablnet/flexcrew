import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.js';
// Importing the controller applies the persisted theme before first paint.
import './lib/theme/themeController.js';
import './lib/displayController.js';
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
