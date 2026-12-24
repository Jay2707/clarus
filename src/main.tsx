import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/libre-franklin';
import '@fontsource/courier-prime/400.css';
import '@fontsource/courier-prime/700.css';
import './style.css';
import { App } from './App';

// Builds before the rename kept policies on the device. Clear anything they left.
try {
  indexedDB.deleteDatabase('proviso');
} catch {
  // Storage is blocked, so there is nothing to clear.
}

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
