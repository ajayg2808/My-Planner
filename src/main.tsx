import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { CalendarWorkspace } from './components/CalendarWorkspace';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ToastProvider } from './state/toast';
import './styles/app.css';

const container = document.getElementById('root');
if (!container) throw new Error('Root container is missing.');

createRoot(container).render(
  <StrictMode>
    <ErrorBoundary>
      <ToastProvider>
        <CalendarWorkspace />
      </ToastProvider>
    </ErrorBoundary>
  </StrictMode>,
);

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => undefined);
  });
}
