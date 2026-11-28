import { QueryClient } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './index.css';

const root = document.getElementById('root');
if (!root) throw new Error('index.html has no #root element');

createRoot(root).render(
  <StrictMode>
    {/* One retry rides out a blip; more would keep the loading state up for seconds when a service is down. */}
    <App queryClient={new QueryClient({ defaultOptions: { queries: { retry: 1 } } })} />
  </StrictMode>,
);
