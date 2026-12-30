import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { HttpResponse } from 'msw/http';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { customer } from '../test/builders';
import { problem, serveCreatedCustomer, serveMerchants } from '../test/handlers';
import { renderApp } from '../test/renderApp';
import { rememberCustomers } from '../test/storage';

/**
 * The map is laid out with no size in jsdom, so a click's offset from the top-left corner is its offset in pixels from
 * the map centre (downtown Austin). At the opening zoom one pixel is about 66 m: 50 px east is inside the 8 km demo
 * area, 200 px east is outside it.
 */
const INSIDE = { clientX: 50, clientY: 0 };
const OUTSIDE = { clientX: 200, clientY: 0 };

/** The instruction beside the map, which is also the pin's error sentence. */
const CHOOSE_THE_SPOT = 'Choose the spot on the map where deliveries go, inside the circle.';

function map() {
  return screen.getByRole('region', { name: 'Delivery address map' });
}

/**
 * Clicks the map as a browser's mouse does. Browsers send that click as a PointerEvent of type mouse; jsdom's plain
 * MouseEvent would look like a touch tap to Leaflet, which then turns two quick clicks into a double click.
 */
function clickMap(at: { clientX: number; clientY: number }) {
  fireEvent(
    map(),
    new PointerEvent('click', { bubbles: true, cancelable: true, detail: 1, pointerType: 'mouse', ...at }),
  );
}

async function fillDetails(user: ReturnType<typeof renderApp>['user']) {
  await user.type(screen.getByLabelText('Name'), 'Alex Jansen');
  await user.type(screen.getByLabelText('Address'), '500 Congress Ave');
}

/**
 * Opens the customer menu once the merchants show after a create. The header names the new customer just before the page
 * changes, and a menu opened in between closes when focus moves to the new page.
 */
async function openMenuOnMerchants(user: ReturnType<typeof renderApp>['user']) {
  await screen.findByRole('heading', { level: 1, name: 'Merchants' });
  await user.click(screen.getByRole('button', { name: 'Customer Alex Jansen' }));
}

describe('create customer', () => {
  // The merchant list the app opens after a create.
  beforeEach(() => {
    serveMerchants();
  });

  it('creates a customer from a name, an address and a pin, makes them current and opens the merchants', async () => {
    const bodies = serveCreatedCustomer(customer({ id: 7, name: 'Alex Jansen' }));
    const { user } = renderApp('/customers/new');

    expect(screen.getByRole('heading', { level: 1, name: 'Create customer' })).toBeVisible();
    expect(document.title).toBe('Create customer · Dropoff');
    await fillDetails(user);
    await user.click(screen.getByRole('button', { name: 'Place pin at map centre' }));
    expect(within(map()).getByRole('img', { name: 'Delivery address' })).toBeInTheDocument();
    expect(screen.getByText('Pin at 30.2672, -97.7431')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Create customer' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Merchants' })).toBeVisible();
    expect(bodies).toEqual([{ name: 'Alex Jansen', address: '500 Congress Ave', lat: 30.2672, lng: -97.7431 }]);
    expect(screen.getByRole('button', { name: 'Customer Alex Jansen' })).toBeVisible();
  });

  it('replaces a remembered customer whose id the new customer reuses, as after a fresh database', async () => {
    rememberCustomers([{ id: 7, name: 'Old Name' }], 7);
    serveCreatedCustomer(customer({ id: 7, name: 'Alex Jansen' }));
    const { user } = renderApp('/customers/new');

    await fillDetails(user);
    await user.click(screen.getByRole('button', { name: 'Place pin at map centre' }));
    await user.click(screen.getByRole('button', { name: 'Create customer' }));

    await openMenuOnMerchants(user);
    expect(screen.getAllByRole('button', { name: 'Alex Jansen' })).toHaveLength(1);
    expect(screen.queryByText('Old Name')).not.toBeInTheDocument();
  });

  it('sets the pin where the map is clicked inside the demo area', async () => {
    const bodies = serveCreatedCustomer();
    const { user } = renderApp('/customers/new');

    await fillDetails(user);
    clickMap(INSIDE);
    expect(within(map()).getByRole('img', { name: 'Delivery address' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Create customer' }));

    await screen.findByRole('heading', { level: 1, name: 'Merchants' });
    const [body] = bodies as { lat: number; lng: number }[];
    expect(body?.lat).toBeCloseTo(30.2672, 3);
    // 50 px east of downtown at about 66 m a pixel: roughly 3.3 km, 0.034 degrees of longitude.
    expect(body?.lng).toBeCloseTo(-97.7431 + 0.034, 2);
  });

  it('saves a pin placed on the next copy of the world map with its real longitude', async () => {
    const bodies = serveCreatedCustomer();
    const { user } = renderApp('/customers/new');

    await fillDetails(user);
    // The world is 256 px wide at zoom 0 and doubles with each zoom; the map opens at zoom 11.
    clickMap({ clientX: INSIDE.clientX - 256 * 2 ** 11, clientY: 0 });
    await user.click(screen.getByRole('button', { name: 'Create customer' }));

    await screen.findByRole('heading', { level: 1, name: 'Merchants' });
    const [body] = bodies as { lng: number }[];
    expect(body?.lng).toBeCloseTo(-97.7431 + 0.034, 2);
  });

  it('keeps the pin where it was and says why when the map is clicked outside the demo area', async () => {
    const { user } = renderApp('/customers/new');

    clickMap(OUTSIDE);

    expect(within(map()).queryByRole('img', { name: 'Delivery address' })).not.toBeInTheDocument();
    expect(
      screen.getByText('That spot is outside the Austin demo area, so the pin did not move. Choose a spot inside the circle.'),
    ).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Place pin at map centre' }));
    clickMap(OUTSIDE);

    expect(screen.getByText(/the pin did not move/)).toBeVisible();
    expect(screen.getByText('Pin at 30.2672, -97.7431')).toBeVisible();

    clickMap(INSIDE);

    expect(screen.queryByText(/the pin did not move/)).not.toBeInTheDocument();
  });

  it('asks for every missing detail on submit, focusing the first, without sending anything', async () => {
    const bodies = serveCreatedCustomer();
    const { user } = renderApp('/customers/new');

    await user.type(screen.getByLabelText('Address'), '   ');
    await user.click(screen.getByRole('button', { name: 'Create customer' }));

    expect(screen.getByLabelText('Name')).toHaveFocus();
    expect(screen.getByLabelText('Name')).toHaveAccessibleDescription('Enter a name, up to 200 characters.');
    expect(screen.getByLabelText('Name')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText('Address')).toHaveAccessibleDescription('Enter an address, up to 500 characters.');
    expect(map()).toHaveAccessibleDescription(CHOOSE_THE_SPOT);
    expect(bodies).toEqual([]);

    await fillDetails(user);
    await user.click(screen.getByRole('button', { name: 'Create customer' }));

    expect(map()).toHaveFocus();
    expect(screen.getByLabelText('Name')).not.toHaveAccessibleDescription();
    expect(screen.getByLabelText('Name')).not.toHaveAttribute('aria-invalid');
  });

  it.each([
    ['a blank name', { field: 'name', message: 'must not be blank' }, 'Name', 'Enter a name, up to 200 characters.'],
    [
      'a long address',
      { field: 'address', message: 'size must be between 0 and 500' },
      'Address',
      'Enter an address, up to 500 characters.',
    ],
  ])('shows the service rejecting %s as a sentence under that field', async (_, error, label, sentence) => {
    serveCreatedCustomer(() => problem(400, 'VALIDATION_FAILED', [error]));
    const { user } = renderApp('/customers/new');

    await fillDetails(user);
    await user.click(screen.getByRole('button', { name: 'Place pin at map centre' }));
    await user.click(screen.getByRole('button', { name: 'Create customer' }));

    expect(await screen.findByText(sentence)).toBeVisible();
    expect(screen.getByLabelText(label)).toHaveAccessibleDescription(sentence);
    expect(screen.getByLabelText(label)).toHaveFocus();
    expect(screen.queryByText('must not be blank')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Create customer' })).toBeVisible();
  });

  it('shows the service rejecting the coordinates as a sentence about the pin', async () => {
    serveCreatedCustomer(() =>
      problem(400, 'VALIDATION_FAILED', [
        { field: 'lat', message: 'must be between -90 and 90' },
        { field: 'lng', message: 'must be between -180 and 180' },
      ]),
    );
    const { user } = renderApp('/customers/new');

    await fillDetails(user);
    await user.click(screen.getByRole('button', { name: 'Place pin at map centre' }));
    await user.click(screen.getByRole('button', { name: 'Create customer' }));

    await waitFor(() => {
      expect(map()).toHaveAttribute('aria-describedby');
    });
    const error = document.getElementById(map().getAttribute('aria-describedby') ?? '');
    expect(error).toHaveTextContent(CHOOSE_THE_SPOT);
    expect(error).toBeVisible();
    expect(map()).toHaveAccessibleDescription(CHOOSE_THE_SPOT);
    expect(map()).toHaveFocus();
  });

  it.each([
    ['a server error', () => problem(500, 'INTERNAL_ERROR')],
    ['a malformed request', () => problem(400, 'MALFORMED_REQUEST')],
    [
      'a validation error on an unknown field',
      () => problem(400, 'VALIDATION_FAILED', [{ field: 'nickname', message: 'must not be null' }]),
    ],
    ['no connection', () => HttpResponse.error()],
  ])('says the customer could not be created after %s, and creates it on the next try', async (_, failure) => {
    let calls = 0;
    serveCreatedCustomer(() => {
      calls += 1;
      return calls === 1 ? failure() : HttpResponse.json(customer(), { status: 201 });
    });
    const { user } = renderApp('/customers/new');

    await fillDetails(user);
    await user.click(screen.getByRole('button', { name: 'Place pin at map centre' }));
    await user.click(screen.getByRole('button', { name: 'Create customer' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The customer could not be created; check that the services are running, then try again.',
    );

    await user.click(screen.getByRole('button', { name: 'Create customer' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Merchants' })).toBeVisible();
  });

  it('sends one request when Create customer is pressed twice', async () => {
    let release = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const bodies = serveCreatedCustomer(async () => {
      await gate;
      return HttpResponse.json(customer(), { status: 201 });
    });
    const { user } = renderApp('/customers/new');

    await fillDetails(user);
    await user.click(screen.getByRole('button', { name: 'Place pin at map centre' }));
    const createCustomer = screen.getByRole('button', { name: 'Create customer' });
    // Both presses before the page renders again, as two quick taps can come.
    act(() => {
      createCustomer.click();
      createCustomer.click();
    });
    expect(screen.getByRole('status')).toHaveTextContent('Creating customer');
    release();

    expect(await screen.findByRole('heading', { level: 1, name: 'Merchants' })).toBeVisible();
    expect(bodies).toHaveLength(1);
  });

  it('still reports the customer as created when the browser refuses to store them', async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Storage is full', 'QuotaExceededError');
    });
    const bodies = serveCreatedCustomer();
    const { user } = renderApp('/customers/new');

    await fillDetails(user);
    await user.click(screen.getByRole('button', { name: 'Place pin at map centre' }));
    await user.click(screen.getByRole('button', { name: 'Create customer' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Merchants' })).toBeVisible();
    expect(bodies).toHaveLength(1);
  });

  it('keeps the customers created before and makes the new one current', async () => {
    rememberCustomers([{ id: 1, name: 'Sam Lee' }], 1);
    serveCreatedCustomer(customer({ id: 7, name: 'Alex Jansen' }));
    const { user } = renderApp('/customers/new');

    await fillDetails(user);
    await user.click(screen.getByRole('button', { name: 'Place pin at map centre' }));
    await user.click(screen.getByRole('button', { name: 'Create customer' }));
    await openMenuOnMerchants(user);

    expect(screen.getByRole('button', { name: 'Sam Lee' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Alex Jansen' })).toHaveAttribute('aria-current', 'true');
  });

  it('says what to do on the map in words for any device, and names the tiles and the demo area beside it', () => {
    renderApp('/customers/new');

    expect(screen.getByText(CHOOSE_THE_SPOT)).toBeVisible();
    expect(screen.getByText('No pin yet.')).toBeVisible();

    expect(within(map()).getByRole('link', { name: 'OpenStreetMap' })).toHaveAttribute(
      'href',
      'https://www.openstreetmap.org/copyright',
    );
    expect(screen.getByText(/within 8 km of downtown Austin/)).toBeVisible();
  });
});
