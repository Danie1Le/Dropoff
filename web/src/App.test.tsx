import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderApp } from './test/renderApp';

describe('app frame', () => {
  it('shows a page-not-found page for an unknown address', () => {
    renderApp('/no-such-page');

    expect(screen.getByRole('heading', { level: 1, name: 'Page not found' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'Browse merchants' })).toHaveAttribute('href', '/');
    expect(document.title).toBe('Page not found · Dropoff');
  });

  it('starts with a skip link to the main content and names the nav', async () => {
    const { user } = renderApp('/no-such-page');

    await user.tab();

    expect(screen.getByRole('link', { name: 'Skip to main content' })).toHaveFocus();
    expect(screen.getByRole('link', { name: 'Skip to main content' })).toHaveAttribute('href', '#main');
    expect(screen.getByRole('main')).toHaveAttribute('id', 'main');
    expect(screen.getByRole('navigation', { name: 'Main' })).toContainElement(
      screen.getByRole('link', { name: 'Merchants' }),
    );
  });
});
