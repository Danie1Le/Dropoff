import { QueryClient } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { App } from '../App';

/**
 * Renders the whole app at `path`, as a browser opening that URL would, with a fresh query cache that never retries
 * (so an error response shows at once). The returned `user` types without a timer tick per key (`delay: null`), which
 * keeps screen tests fast under load.
 */
export function renderApp(path: string) {
  window.history.pushState(null, '', path);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return { user: userEvent.setup({ delay: null }), ...render(<App queryClient={queryClient} />) };
}
