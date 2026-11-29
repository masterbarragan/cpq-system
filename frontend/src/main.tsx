import '@fontsource/manrope/latin-400.css';
import '@fontsource/manrope/latin-500.css';
import '@fontsource/manrope/latin-600.css';
import '@fontsource/manrope/latin-700.css';
import '@fontsource/manrope/latin-800.css';
import '@fontsource/dm-mono/latin-400.css';
import '@fontsource/dm-mono/latin-500.css';
import './global.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { App } from './App';
import { applyToDocument, type Density, type Theme } from './design/root';

// Apply StyleX theme classes as early as possible. index.html already set data-theme / data-density inline.
const d = document.documentElement.dataset;
applyToDocument(d.theme === 'light' ? ('light' satisfies Theme) : 'dark', d.density === 'comfortable' ? ('comfortable' satisfies Density) : 'compact');

// StyleX dev-only wiring (style guide 2.2): in dev the CSS comes from a virtual endpoint;
// in `vite build` the plugin appends it to the emitted CSS asset.
if (import.meta.env.DEV) {
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = '/virtual:stylex.css';
  document.head.appendChild(link);
  void import('virtual:stylex:runtime');
}

const root = document.getElementById('root');
if (!root) throw new Error('#root missing');
createRoot(root).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
);
// qa probe B1
// qa probe B6a
// qa probe B6b
