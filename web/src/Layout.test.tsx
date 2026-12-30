import { render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { Link, MemoryRouter, Route, Routes, useSearchParams } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Layout } from './Layout';
import { renderApp } from './test/renderApp';

/** The page's scroll position; jsdom has no layout, so it keeps whatever it is given. */
const page = document.documentElement;

describe('moving between pages', () => {
  afterEach(() => {
    page.scrollTop = 0;
  });

  it('opens a followed link at the top and moves focus to the main region', async () => {
    const { user } = renderApp('/no-such-page');
    page.scrollTop = 500;

    await user.click(screen.getByRole('link', { name: 'Your orders' }));

    expect(screen.getByRole('heading', { level: 1, name: 'Your orders' })).toBeVisible();
    expect(page.scrollTop).toBe(0);
    expect(screen.getByRole('main')).toHaveFocus();
  });

  it('leaves focus alone on the first load', () => {
    renderApp('/no-such-page');

    expect(document.body).toHaveFocus();
  });

  it('moves focus on Back but leaves the scroll position to the browser, which restores it', async () => {
    const { user } = renderApp('/no-such-page');
    await user.click(screen.getByRole('link', { name: 'Your orders' }));
    screen.getByRole('link', { name: 'Your orders' }).focus();
    page.scrollTop = 500;

    window.history.back();

    expect(await screen.findByRole('heading', { level: 1, name: 'Page not found' })).toBeVisible();
    expect(screen.getByRole('main')).toHaveFocus();
    expect(page.scrollTop).toBe(500);
  });
});

describe('a page that fails to render', () => {
  /** A page that cannot be shown for one query (`?page=2`). */
  function FailsOnPageTwo() {
    const [params] = useSearchParams();
    if (params.get('page') === '2') throw new Error('page 2 cannot be shown');
    return (
      <>
        <h1>Shown</h1>
        <Link to="/?page=2">Page two</Link>
      </>
    );
  }

  beforeEach(() => {
    // React reports the caught error on the console.
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  it('recovers on the same path with another query', async () => {
    render(
      <MemoryRouter>
        <Routes>
          <Route element={<Layout />}>
            <Route index element={<FailsOnPageTwo />} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );
    const user = userEvent.setup({ delay: null });
    await user.click(screen.getByRole('link', { name: 'Page two' }));
    expect(screen.getByRole('alert')).toHaveTextContent('This page could not be shown.');

    await user.click(screen.getByRole('link', { name: 'Merchants' }));

    expect(screen.getByRole('heading', { name: 'Shown' })).toBeVisible();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
