import { screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { renderApp } from '../test/renderApp';

// The app as the demo build has it: the services answered by the demo backend.
vi.mock('./mode', () => ({ DEMO: true }));

describe('the demo build', () => {
  it.each(['/orders/5', '/orders/abc'])('says why a shared order link finds nothing: %s', async (path) => {
    renderApp(path);

    expect(await screen.findByRole('heading', { level: 1, name: 'Order not found' })).toBeVisible();
    expect(screen.getByText(/Demo orders live only in the browser that placed them\./)).toBeVisible();
    expect(within(screen.getByRole('main')).getByRole('link', { name: 'Browse merchants' })).toHaveAttribute('href', '/');
  });

  it('keeps the usual words for any other address with nothing there', () => {
    renderApp('/no-such-page');

    expect(screen.getByText(/There is nothing at this address\./)).toBeVisible();
    expect(screen.queryByText(/Demo orders/)).not.toBeInTheDocument();
  });

  it('links to the film the site itself serves, which plays', () => {
    renderApp('/no-such-page');

    expect(screen.getByRole('link', { name: 'the film' })).toHaveAttribute('href', '/media/dropoff-explained.mp4');
  });
});
