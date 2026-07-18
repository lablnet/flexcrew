import React from 'react';
import ReactDOM from 'react-dom/client';
// Importing the controller applies the persisted theme tokens before first paint.
import '@flexcrew/ui';
import './lib/displayController.js';
import { ChatWindowApp } from './components/chatWindow/ChatWindowApp.js';
import './index.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <div className="h-full"><ChatWindowApp /></div>
  </React.StrictMode>
);
