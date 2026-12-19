import React from 'react';
import ReactDOM from 'react-dom/client';
// The theme controller applies the persisted theme before first paint. It is used, not only
// imported: `@flexcrew/ui` declares only its CSS as side effects, so a bare import is dropped.
import { themeController } from '@flexcrew/ui';
import { CrewApp } from './components/crew/CrewApp.js';
import './index.css';

themeController.watchSystem();

document.documentElement.style.backgroundColor = 'transparent';
document.body.style.backgroundColor = 'transparent';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <CrewApp />
  </React.StrictMode>
);
