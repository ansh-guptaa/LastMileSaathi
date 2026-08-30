import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@hackathon-os/product-ui/tokens.css';
import './styles.css';
import { AuthProvider } from './adapters/firebase/AuthProvider';
import { AuthGate } from './app/AuthGate';
import { PublicTrackingScreen } from './features/public/PublicTrackingScreen';

const publicTracking = window.location.pathname.match(/^\/track\/(LMS\d{10})\/?$/i)?.[1];
createRoot(document.getElementById('root')!).render(<StrictMode>{publicTracking ? <PublicTrackingScreen awbNumber={publicTracking.toUpperCase()} /> : <AuthProvider><AuthGate /></AuthProvider>}</StrictMode>);
