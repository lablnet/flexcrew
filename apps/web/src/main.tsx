import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
// Importing the design system applies the persisted theme and display prefs before first paint.
import { displayController } from '@flexcrew/ui';
import { App } from './App.js';
import { WebChatHost } from './components/chat/WebChatHost.js';
import './index.css';

displayController.apply();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <WebChatHost>
      <App />
    </WebChatHost>
  </StrictMode>,
);
