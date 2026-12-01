import { QueryClient } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { demoStompClient, rememberDemoCustomer } from './demo';
import { DEMO } from './demo/mode';
import { StompContext } from './orders/orderTopic';
import './index.css';

const root = document.getElementById('root');
if (!root) throw new Error('index.html has no #root element');

// One retry rides out a blip; more would keep the loading state up for seconds when a service is down.
const app = <App queryClient={new QueryClient({ defaultOptions: { queries: { retry: 1 } } })} />;

if (DEMO) rememberDemoCustomer();

createRoot(root).render(
  <StrictMode>
    {/* The demo build tracks orders over the in-browser simulation instead of order-service's /ws. */}
    {DEMO ? <StompContext value={demoStompClient}>{app}</StompContext> : app}
  </StrictMode>,
);
