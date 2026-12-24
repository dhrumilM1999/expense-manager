import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import ErrorBoundary from './components/ui/ErrorBoundary';
import './index.css';
import { setLandingHtml } from './pages/Landing';

// The public home page is static HTML inside #root (for search engines). Keep a copy before
// React takes over, so the app can show the same page at "/" to signed-out visitors.
setLandingHtml(document.getElementById('landing')?.outerHTML ?? '');

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </ErrorBoundary>
  </React.StrictMode>
);
