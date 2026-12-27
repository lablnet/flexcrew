import React from 'react';
import ReactDOM from 'react-dom/client';
// The theme controller applies the persisted theme before first paint. It is used, not only
// imported: `@flexcrew/ui` declares only its CSS as side effects, so a bare import is dropped.
import { themeController } from '@flexcrew/ui';
import './lib/displayController.js';
import { FIXED_DEFAULT_SIZE } from './lib/displayPrefs.js';
import { ChatWindowApp } from './components/chatWindow/ChatWindowApp.js';
import './index.css';

themeController.watchSystem();

// This window is small by design, so its text does not shrink to fit the way the main window's does.
document.documentElement.style.setProperty(...FIXED_DEFAULT_SIZE);

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <div className="h-full"><ChatWindowApp /></div>
  </React.StrictMode>
);
