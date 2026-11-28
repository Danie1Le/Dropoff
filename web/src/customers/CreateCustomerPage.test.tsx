import { fireEvent, screen, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw/http';
import { describe, expect, it, vi } from 'vitest';
import { customer, merchantPage } from '../test/builders';
import { renderApp } from '../test/renderApp';
import { server } from '../test/server';
import { rememberCustomers } from '../test/storage';

const CUSTOMERS = '/api/order/v1/customers';

/**
 * Answers the create-customer request with `respond`, recording each request body. The merchant list the app opens
 * after a create answers empty.
 */
function serveCreate(
  respond: () => Response | Promise<Response> = () => HttpResponse.json(customer(), { status: 201 }),
) {
  const bodies: unknown[] = [];
  server.use(
    http.post(CUSTOMERS, async ({ request }) => {
      bodies.push(await request.json());
      return respond();
    }),
    http.get('/api/merchant/v1/merchants', () => HttpResponse.json(merchantPage([]))),
  );
  return bodies;
}

function validationFailed(...errors: { field: string; message: string }[]) {
  return HttpResponse.json(
    {
      type: 'about:blank',
      title: 'Bad Request',
      status: 400,
      detail: 'The request has invalid fields.',
      code: 'VALIDATION_FAILED',
      errors,
    },
    { status: 400 },
  );
}

/**
 * The map is laid out with no size in jsdom, so a click's offset from the top-left corner is its offset in pixels from
 * the map centre (downtown Austin). At the opening zoom one pixel is about 66 m: 50 px east is inside the 8 km demo
 * area, 200 px east is outside it.
 */
const INSIDE = { clientX: 50, clientY: 0 };
const OUTSIDE = { clientX: 200, clientY: 0 };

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

describe('create customer', () => {
  it('creates a customer from a name, an address and a pin, makes them current and opens the merchants', async () => {
    const bodies = serveCreate(() => HttpResponse.json(customer({ id: 7, name: 'Alex Jansen' }), { status: 201 }));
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
    serveCreate(() => HttpResponse.json(customer({ id: 7, name: 'Alex Jansen' }), { status: 201 }));
    const { user } = renderApp('/customers/new');

    await fillDetails(user);
    await user.click(screen.getByRole('button', { name: 'Place pin at map centre' }));
    await user.click(screen.getByRole('button', { name: 'Create customer' }));

    await user.click(await screen.findByRole('button', { name: 'Customer Alex Jansen' }));
    expect(screen.getAllByRole('button', { name: 'Alex Jansen' })).toHaveLength(1);
    expect(screen.queryByText('Old Name')).not.toBeInTheDocument();
  });

  it('sets the pin where the map is clicked inside the demo area', async () => {
    const bodies = serveCreate();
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

  it('keeps the pin where it was and says why when the map is clicked outside the demo area', async () => {
    const { user } = renderApp('/customers/new');

    clickMap(OUTSIDE);

    expect(within(map()).queryByRole('img', { name: 'Delivery address' })).not.toBeInTheDocument();
    expect(
      screen.getByText('That spot is outside the Austin demo area, so the pin did not move. Click inside the circle.'),
    ).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Place pin at map centre' }));
    clickMap(OUTSIDE);

    expect(screen.getByText(/the pin did not move/)).toBeVisible();
    expect(screen.getByText('Pin at 30.2672, -97.7431')).toBeVisible();

    clickMap(INSIDE);

    expect(screen.queryByText(/the pin did not move/)).not.toBeInTheDocument();
  });

  it('asks for every missing detail on submit, focusing the first, without sending anything', async () => {
    const bodies = serveCreate();
    const { user } = renderApp('/customers/new');

    await user.type(screen.getByLabelText('Address'), '   ');
    await user.click(screen.getByRole('button', { name: 'Create customer' }));

    expect(screen.getByLabelText('Name')).toHaveFocus();
    expect(screen.getByLabelText('Name')).toHaveAccessibleDescription('Enter a name, up to 200 characters.');
    expect(screen.getByLabelText('Name')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText('Address')).toHaveAccessibleDescription('Enter an address, up to 500 characters.');
    expect(map()).toHaveAccessibleDescription('Click the map inside the circle to pin the delivery address.');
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
    serveCreate(() => validationFailed(error));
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
    serveCreate(() =>
      validationFailed(
        { field: 'lat', message: 'must be between -90 and 90' },
        { field: 'lng', message: 'must be between -180 and 180' },
      ),
    );
    const { user } = renderApp('/customers/new');

    await fillDetails(user);
    await user.click(screen.getByRole('button', { name: 'Place pin at map centre' }));
    await user.click(screen.getByRole('button', { name: 'Create customer' }));

    expect(await screen.findByText('Click the map inside the circle to pin the delivery address.')).toBeVisible();
    expect(map()).toHaveFocus();
  });

  it.each([
    ['a server error', () => HttpResponse.json({ code: 'INTERNAL_ERROR', status: 500 }, { status: 500 })],
    ['a malformed request', () => HttpResponse.json({ code: 'MALFORMED_REQUEST', status: 400 }, { status: 400 })],
    [
      'a validation error on an unknown field',
      () => validationFailed({ field: 'nickname', message: 'must not be null' }),
    ],
    ['no connection', () => HttpResponse.error()],
  ])('says the customer could not be created after %s, and creates it on the next try', async (_, failure) => {
    let calls = 0;
    serveCreate(() => {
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
    const bodies = serveCreate(async () => {
      await gate;
      return HttpResponse.json(customer(), { status: 201 });
    });
    const { user } = renderApp('/customers/new');

    await fillDetails(user);
    await user.click(screen.getByRole('button', { name: 'Place pin at map centre' }));
    await user.click(screen.getByRole('button', { name: 'Create customer' }));
    await user.click(screen.getByRole('button', { name: 'Create customer' }));
    expect(screen.getByRole('status')).toHaveTextContent('Creating customer');
    release();

    expect(await screen.findByRole('heading', { level: 1, name: 'Merchants' })).toBeVisible();
    expect(bodies).toHaveLength(1);
  });

  it('still reports the customer as created when the browser refuses to store them', async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Storage is full', 'QuotaExceededError');
    });
    const bodies = serveCreate();
    const { user } = renderApp('/customers/new');

    await fillDetails(user);
    await user.click(screen.getByRole('button', { name: 'Place pin at map centre' }));
    await user.click(screen.getByRole('button', { name: 'Create customer' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Merchants' })).toBeVisible();
    expect(bodies).toHaveLength(1);
  });

  it('keeps the customers created before and makes the new one current', async () => {
    rememberCustomers([{ id: 1, name: 'Sam Lee' }], 1);
    serveCreate(() => HttpResponse.json(customer({ id: 7, name: 'Alex Jansen' }), { status: 201 }));
    const { user } = renderApp('/customers/new');

    await fillDetails(user);
    await user.click(screen.getByRole('button', { name: 'Place pin at map centre' }));
    await user.click(screen.getByRole('button', { name: 'Create customer' }));
    await user.click(await screen.findByRole('button', { name: 'Customer Alex Jansen' }));

    expect(screen.getByRole('button', { name: 'Sam Lee' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Alex Jansen' })).toHaveAttribute('aria-current', 'true');
  });

  it('names the map tiles and the demo area in text beside the map', () => {
    renderApp('/customers/new');

    expect(within(map()).getByRole('link', { name: 'OpenStreetMap' })).toHaveAttribute(
      'href',
      'https://www.openstreetmap.org/copyright',
    );
    expect(screen.getByText(/within 8 km of downtown Austin/)).toBeVisible();
  });
});
