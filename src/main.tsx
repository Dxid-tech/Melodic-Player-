import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { initAndroidBridge } from './lib/androidBridge';
import { AndroidAuthBridge } from './components/AndroidAuthBridge';
import { ErrorBoundary } from './components/ErrorBoundary';

const isApkAuthBridge =
  typeof window !== 'undefined' &&
  new URLSearchParams(window.location.search).get('melodic_apk_auth') === '1';

if (!isApkAuthBridge) {
  try {
    initAndroidBridge();
  } catch (err) {
    console.error('[Melodic] initAndroidBridge failed:', err);
  }
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    {isApkAuthBridge ? <AndroidAuthBridge /> : <App />}
  </ErrorBoundary>
);
