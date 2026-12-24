import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

// Register offline service worker safely for PWA and Android APK WebViews
try {
  registerSW({
    immediate: true,
    onRegisterError() {
      // Restricted WebViews without ServiceWorker still run IndexedDB offline
    },
  });
} catch {
  // Ignore unsupported SW environment
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
