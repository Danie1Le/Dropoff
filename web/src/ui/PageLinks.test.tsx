import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { PageLinks, PastLastPage } from './PageLinks';

/** PageLinks for the page on screen, zero-based `number` as Spring numbers it. */
function renderPageLinks(number: number, totalPages: number) {
  render(
    <MemoryRouter>
      <PageLinks shown={{ number, totalPages }} label="Merchant pages" />
    </MemoryRouter>,
  );
  return screen.getByRole('navigation', { name: 'Merchant pages' });
}

describe('PageLinks', () => {
  it('links to the pages either side of a middle page', () => {
    const nav = renderPageLinks(1, 3);

    expect(within(nav).getByText('Page 2 of 3')).toBeVisible();
    expect(within(nav).getByRole('link', { name: 'Previous page' })).toHaveAttribute('href', '/?page=1');
    expect(within(nav).getByRole('link', { name: 'Next page' })).toHaveAttribute('href', '/?page=3');
  });

  it('offers no previous page on the first page', () => {
    const nav = renderPageLinks(0, 3);

    expect(within(nav).getByText('Page 1 of 3')).toBeVisible();
    expect(within(nav).queryByRole('link', { name: 'Previous page' })).not.toBeInTheDocument();
    expect(within(nav).getByRole('link', { name: 'Next page' })).toHaveAttribute('href', '/?page=2');
  });

  it('offers no next page on the last page', () => {
    const nav = renderPageLinks(2, 3);

    expect(within(nav).getByRole('link', { name: 'Previous page' })).toHaveAttribute('href', '/?page=2');
    expect(within(nav).queryByRole('link', { name: 'Next page' })).not.toBeInTheDocument();
  });

  it('shows nothing when there is only one page', () => {
    render(
      <MemoryRouter>
        <PageLinks shown={{ number: 0, totalPages: 1 }} label="Merchant pages" />
      </MemoryRouter>,
    );

    expect(screen.queryByRole('navigation', { name: 'Merchant pages' })).not.toBeInTheDocument();
    expect(screen.queryByText(/Page 1 of 1/)).not.toBeInTheDocument();
  });
});

describe('PastLastPage', () => {
  it('names the noun and links to the first page', () => {
    render(
      <MemoryRouter>
        <PastLastPage noun="order" />
      </MemoryRouter>,
    );

    expect(screen.getByText(/This page is past the last order\./)).toBeVisible();
    expect(screen.getByRole('link', { name: 'Go to the first page' })).toHaveAttribute('href', '/?page=1');
  });
});
