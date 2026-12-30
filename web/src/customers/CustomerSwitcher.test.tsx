import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderApp } from '../test/renderApp';
import { rememberCustomers } from '../test/storage';

/** Customer switching lives in the header, so these open a page with nothing to load. */
const QUIET_PAGE = '/no-such-page';

describe('customer switcher', () => {
  it('offers to create a customer when none has been created in this browser', async () => {
    const { user } = renderApp(QUIET_PAGE);

    await user.click(screen.getByRole('link', { name: 'Create customer' }));

    expect(screen.getByRole('heading', { level: 1, name: 'Create customer' })).toBeVisible();
    expect(window.location.pathname).toBe('/customers/new');
  });

  it('shows the current customer in the header and switches to another one', async () => {
    rememberCustomers(
      [
        { id: 1, name: 'Sam Lee' },
        { id: 2, name: 'Alex Jansen' },
      ],
      1,
    );
    const { user } = renderApp(QUIET_PAGE);

    const toggle = screen.getByRole('button', { name: 'Customer Sam Lee' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('button', { name: 'Alex Jansen' })).not.toBeInTheDocument();

    await user.click(toggle);

    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('button', { name: 'Sam Lee' })).toHaveAttribute('aria-current', 'true');
    expect(screen.getByRole('button', { name: 'Alex Jansen' })).not.toHaveAttribute('aria-current');

    await user.click(screen.getByRole('button', { name: 'Alex Jansen' }));

    expect(screen.getByRole('button', { name: 'Customer Alex Jansen' })).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('button', { name: 'Sam Lee' })).not.toBeInTheDocument();
  });

  it.each([
    ['Sam Lee', 'SL', 'Customer Sam Lee'],
    ['Cher', 'C', 'Customer Cher'],
    ['Ana María de la Cruz', 'AC', 'Customer Ana María de la Cruz'],
    ['  élodie   martin ', 'ÉM', 'Customer élodie martin'],
  ])('shows %j as the initials %s while the button keeps the full name', (name, initials, buttonName) => {
    rememberCustomers([{ id: 1, name }], 1);

    renderApp(QUIET_PAGE);

    const toggle = screen.getByRole('button', { name: buttonName });
    expect(within(toggle).getByText(initials)).toBeInTheDocument();
  });

  it('remembers the current customer after a reload', async () => {
    rememberCustomers(
      [
        { id: 1, name: 'Sam Lee' },
        { id: 2, name: 'Alex Jansen' },
      ],
      1,
    );
    const first = renderApp(QUIET_PAGE);
    await first.user.click(screen.getByRole('button', { name: 'Customer Sam Lee' }));
    await first.user.click(screen.getByRole('button', { name: 'Alex Jansen' }));
    first.unmount();

    renderApp(QUIET_PAGE);

    expect(screen.getByRole('button', { name: 'Customer Alex Jansen' })).toBeVisible();
  });

  it('opens the create customer page from the switcher and closes it', async () => {
    rememberCustomers([{ id: 1, name: 'Sam Lee' }], 1);
    const { user } = renderApp(QUIET_PAGE);

    await user.click(screen.getByRole('button', { name: 'Customer Sam Lee' }));
    await user.click(screen.getByRole('link', { name: 'Create customer' }));

    expect(screen.getByRole('heading', { level: 1, name: 'Create customer' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Customer Sam Lee' })).toHaveAttribute('aria-expanded', 'false');
  });

  it('closes on Escape and returns focus to the switcher', async () => {
    rememberCustomers([{ id: 1, name: 'Sam Lee' }], 1);
    const { user } = renderApp(QUIET_PAGE);
    const toggle = screen.getByRole('button', { name: 'Customer Sam Lee' });

    await user.click(toggle);
    await user.tab();
    expect(screen.getByRole('button', { name: 'Sam Lee' })).toHaveFocus();
    await user.keyboard('{Escape}');

    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(toggle).toHaveFocus();
  });

  it.each([
    ['forwards, past its last link', 3, false, 'Browse merchants'],
    ['backwards, before the switcher', 1, true, 'Your orders'],
  ])('closes when keyboard focus leaves it %s', async (_, tabs, shift, reached) => {
    rememberCustomers([{ id: 1, name: 'Sam Lee' }], 1);
    const { user } = renderApp(QUIET_PAGE);
    const toggle = screen.getByRole('button', { name: 'Customer Sam Lee' });
    await user.click(toggle);

    for (let i = 1; i < tabs; i += 1) await user.tab({ shift });
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await user.tab({ shift });

    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByRole('link', { name: reached })).toHaveFocus();
  });

  it('closes when the page outside it is clicked', async () => {
    rememberCustomers([{ id: 1, name: 'Sam Lee' }], 1);
    const { user } = renderApp(QUIET_PAGE);

    await user.click(screen.getByRole('button', { name: 'Customer Sam Lee' }));
    await user.click(screen.getByRole('heading', { level: 1 }));

    expect(screen.getByRole('button', { name: 'Customer Sam Lee' })).toHaveAttribute('aria-expanded', 'false');
  });

  it.each([
    ['not JSON', '{'],
    ['the wrong shape', '{"customers":[{"id":"1"}],"currentId":1}'],
    ['not a list', '{"customers":"Sam Lee","currentId":1}'],
  ])('treats stored customers that are %s as none', (_, stored) => {
    localStorage.setItem('dropoff.customers', stored);

    renderApp(QUIET_PAGE);

    expect(screen.getByRole('link', { name: 'Create customer' })).toBeVisible();
  });

  it('keeps the readable stored customers when one entry is unreadable', async () => {
    localStorage.setItem(
      'dropoff.customers',
      '{"customers":[{"id":"1","name":"Bad Id"},{"id":2,"name":"Sam Lee"}],"currentId":2}',
    );
    const { user } = renderApp(QUIET_PAGE);

    await user.click(screen.getByRole('button', { name: 'Customer Sam Lee' }));

    expect(screen.getByRole('button', { name: 'Sam Lee' })).toHaveAttribute('aria-current', 'true');
    expect(screen.queryByText('Bad Id')).not.toBeInTheDocument();
  });

  it('acts as the first stored customer when the current one is not among them', () => {
    rememberCustomers([{ id: 1, name: 'Sam Lee' }], 9);

    renderApp(QUIET_PAGE);

    expect(screen.getByRole('button', { name: 'Customer Sam Lee' })).toBeVisible();
  });
});
