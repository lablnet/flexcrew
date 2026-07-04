import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
// Importing the design system applies the persisted theme before first paint.
import { ChatHostProvider } from '@flexcrew/ui';
import { App } from './App.js';
import { modelLabel } from './lib/models.js';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ChatHostProvider value={{ modelLabel }}>
      <App />
    </ChatHostProvider>
  </StrictMode>,
);
