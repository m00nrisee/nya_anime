import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import { AuthProvider } from './lib/auth';
import { ToastProvider } from './components/ui';
import { ConfirmProvider, TooltipLayer } from './components/ds';
import './lib/prefs';
import { installErrorReporter } from './lib/errorReport';
import './styles.css';
import './ds.css';
import './responsive.css';
import './v5.css';
import './themes.css';
import './tools.css';

installErrorReporter();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <ToastProvider>
          <ConfirmProvider>
            <App />
            <TooltipLayer />
          </ConfirmProvider>
        </ToastProvider>
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>,
);
