import React from 'react';
import ReactDOM from 'react-dom/client';
// Importing the controller applies the persisted theme tokens before first paint.
import '@flexcrew/ui';
import './lib/displayController.js';
import { FIXED_DEFAULT_SIZE } from './lib/displayPrefs.js';
import { ChatWindowApp } from './components/chatWindow/ChatWindowApp.js';
import './index.css';

// This window is small by design, so its text does not shrink to fit the way the main window's does.
document.documentElement.style.setProperty(...FIXED_DEFAULT_SIZE);

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <div className="h-full"><ChatWindowApp /></div>
  </React.StrictMode>
);
