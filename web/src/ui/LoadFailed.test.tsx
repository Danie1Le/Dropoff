import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { LoadFailed } from './LoadFailed';

/**
 * LoadFailed over a query; `load` is the query function, so a test controls every (re)load. The banner stays mounted
 * throughout (as on a screen that keeps showing it while it reloads), whatever the first load gave.
 */
async function renderFailed(load: () => Promise<string>) {
  function Failed() {
    const query = useQuery({ queryKey: ['thing'], queryFn: load });
    return <LoadFailed message="The merchants could not be loaded." query={query} noun="merchants" />;
  }
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <Failed />
    </QueryClientProvider>,
  );
  await waitFor(() => {
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
  return userEvent.setup({ delay: null });
}

describe('LoadFailed and ReloadButton', () => {
  it('shows the message as an alert with a button named after the noun', async () => {
    await renderFailed(() => Promise.reject(new Error('down')));

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('The merchants could not be loaded.');
    expect(screen.getByRole('button', { name: 'Reload merchants' })).not.toHaveAttribute('aria-disabled', 'true');
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  // With data loaded, TanStack Query would cancel a running refetch and start another on a second refetch(), so only
  // the button's own guard keeps a second press from sending a request.
  it('reloads on a press, says so while it does, and ignores a second press meanwhile', async () => {
    let release = () => {};
    const load = vi
      .fn<() => Promise<string>>()
      .mockResolvedValueOnce('loaded')
      .mockImplementation(
        () =>
          new Promise((_, reject) => {
            release = () => {
              reject(new Error('still down'));
            };
          }),
      );
    const user = await renderFailed(load);
    const reload = screen.getByRole('button', { name: 'Reload merchants' });

    await user.click(reload);

    expect(load).toHaveBeenCalledTimes(2);
    expect(reload).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByRole('status')).toHaveTextContent('Loading merchants');

    await user.click(reload);
    expect(load).toHaveBeenCalledTimes(2);

    release();
    await waitFor(() => {
      expect(reload).toHaveAttribute('aria-disabled', 'false');
    });
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});
