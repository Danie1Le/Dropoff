import { render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { describe, expect, it } from 'vitest';
import { AskForCustomer } from './AskForCustomer';
import { returnPathFrom } from './customerStore';

/** Stands in for Create customer: shows where it would return to. */
function ReturnsTo() {
  return <p>Returns to {returnPathFrom(useLocation().state)}</p>;
}

describe('AskForCustomer', () => {
  it('says why, and links to Create customer, which returns to this page and its query', async () => {
    render(
      <MemoryRouter initialEntries={['/orders?page=2']}>
        <Routes>
          <Route path="/orders" element={<AskForCustomer sentence="Create a customer to see their orders." />} />
          <Route path="/customers/new" element={<ReturnsTo />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText(/Create a customer to see their orders\./)).toBeVisible();
    await userEvent.setup({ delay: null }).click(screen.getByRole('link', { name: 'Create customer' }));

    expect(screen.getByText('Returns to /orders?page=2')).toBeVisible();
  });

  it('puts a role and a class on its paragraph, as an error banner does', () => {
    render(
      <MemoryRouter>
        <AskForCustomer sentence="Dropoff does not know the current customer." role="alert" className="mt-6" />
      </MemoryRouter>,
    );

    expect(screen.getByRole('alert')).toHaveClass('mt-6');
    expect(screen.getByRole('alert')).toHaveTextContent('Dropoff does not know the current customer. Create customer');
  });
});
