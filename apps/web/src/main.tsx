import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
// Importing the design system applies the persisted theme before first paint.
import '@flexcrew/ui';
import { App } from './App.js';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
