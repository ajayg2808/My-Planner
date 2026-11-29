import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
import { SharedPlanView } from './components/SharedPlanView';
import { readShareTokenFromUrl } from './data/share';
import { PlannerProvider } from './state/PlannerProvider';
import { ToastProvider } from './state/toast';
import './styles/app.css';

const sharedPlan = readShareTokenFromUrl();
const container = document.getElementById('root');
if (!container) throw new Error('Root container is missing.');

createRoot(container).render(
  <StrictMode>
    <ErrorBoundary>
      <ToastProvider>
        {sharedPlan ? (
          <SharedPlanView plan={sharedPlan} />
        ) : (
          <PlannerProvider>
            <App />
          </PlannerProvider>
        )}
      </ToastProvider>
    </ErrorBoundary>
  </StrictMode>,
);

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => undefined);
  });
}
