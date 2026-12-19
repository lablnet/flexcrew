import React from 'react';
import ReactDOM from 'react-dom/client';
// The theme controller applies the persisted theme before first paint. It is used, not only
// imported: `@flexcrew/ui` declares only its CSS as side effects, so a bare import is dropped.
import { themeController } from '@flexcrew/ui';
import './lib/displayController.js';
import { ChatWindowApp } from './components/chatWindow/ChatWindowApp.js';
import './index.css';

themeController.watchSystem();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <div className="h-full"><ChatWindowApp /></div>
  </React.StrictMode>
);
