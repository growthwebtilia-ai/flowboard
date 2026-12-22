import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import './styles.css';
import './styles2.css';
import { ErrorBoundary, installGlobalHandlers } from './support.jsx';
import Onboarding from './Onboarding.jsx';
import { DialogHost } from './dialogs.jsx';
import './styles12.css';

installGlobalHandlers();

try { document.documentElement.dataset.theme = localStorage.getItem('mp_theme') || 'dark'; } catch { document.documentElement.dataset.theme = 'dark'; }

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
      <Onboarding />
      <DialogHost />
    </ErrorBoundary>
  </StrictMode>,
);
