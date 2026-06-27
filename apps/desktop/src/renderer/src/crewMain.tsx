import React from 'react';
import ReactDOM from 'react-dom/client';
// Importing the controller applies the persisted theme tokens before first paint.
import './lib/theme/themeController.js';
import { CrewApp } from './components/crews/CrewApp.js';
import './index.css';

document.documentElement.style.backgroundColor = 'transparent';
document.body.style.backgroundColor = 'transparent';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <CrewApp />
  </React.StrictMode>
);
