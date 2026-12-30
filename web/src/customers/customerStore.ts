import { useSyncExternalStore } from 'react';

/**
 * A customer created in this browser: the id the services know them by, the name the header shows and the address their
 * orders go to. Customers remembered before the address was kept have none.
 */
export interface RememberedCustomer {
  id: number;
  name: string;
  address?: string | undefined;
}

interface Saved {
  customers: RememberedCustomer[];
  currentId: number | null;
}

/**
 * The browser is the only list of customers there is: order-service has no endpoint that lists them (spec #163), so
 * the ones created here are kept in local storage, with the current one the app acts as.
 */
const KEY = 'dropoff.customers';
const NONE: Saved = { customers: [], currentId: null };

/** Where Create customer lives, for the pages that send a visitor there. */
export const CREATE_CUSTOMER_PATH = '/customers/new';

/**
 * The navigation state a page sends a visitor to Create customer with: `returnTo` is the page (path and query) to open
 * once the customer is created, as a merchant's menu does for a visitor who places an order before having a customer.
 */
export interface CreateCustomerState {
  returnTo: string;
}

/** The navigation state for Create customer that comes back to `returnTo` afterwards. */
export function createCustomerState(returnTo: string): CreateCustomerState {
  return { returnTo };
}

/**
 * Where Create customer goes once the customer is created: the `returnTo` it was opened with, or the merchants when
 * there is none. Only a path in this app counts (one `/`, not `//`, which a browser reads as another host).
 */
export function returnPathFrom(state: unknown): string {
  const returnTo = (state as Partial<CreateCustomerState> | null)?.returnTo;
  return typeof returnTo === 'string' && returnTo.startsWith('/') && !returnTo.startsWith('//') ? returnTo : '/';
}

const listeners = new Set<() => void>();
let lastRaw: string | null = null;
let last: Saved = NONE;

/** The saved customers; the same object until the stored text changes, as useSyncExternalStore needs. */
function read(): Saved {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(KEY);
  } catch {
    // Storage blocked by the browser: nothing was remembered.
  }
  if (raw !== lastRaw) {
    lastRaw = raw;
    last = parse(raw);
  }
  return last;
}

/**
 * Reads the stored text. A stored value that is not a list (edited by hand, an old format) counts as none; a list
 * keeps the entries this app would have written and drops the others, so one bad entry does not hide the rest.
 */
function parse(raw: string | null): Saved {
  try {
    const saved = JSON.parse(raw ?? 'null') as { customers?: unknown; currentId?: unknown } | null;
    const customers = saved?.customers;
    if (!Array.isArray(customers)) return NONE;
    return { customers: customers.filter(isCustomer), currentId: typeof saved?.currentId === 'number' ? saved.currentId : null };
  } catch {
    return NONE;
  }
}

function isCustomer(value: unknown): value is RememberedCustomer {
  const c = value as Partial<Record<keyof RememberedCustomer, unknown>> | null;
  return (
    Number.isInteger(c?.id) &&
    typeof c?.name === 'string' &&
    (c.address === undefined || typeof c.address === 'string')
  );
}

function write(saved: Saved) {
  try {
    localStorage.setItem(KEY, JSON.stringify(saved));
  } catch {
    // Storage blocked or full: the customer exists in order-service but this browser cannot remember them. Throwing
    // would report a created customer as failed, and a retry would create them twice.
  }
  listeners.forEach((listener) => {
    listener();
  });
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  // Another tab of the app changed the customers.
  window.addEventListener('storage', listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', listener);
  };
}

/**
 * The customers created in this browser, oldest first, and the current one: the stored current customer, or the
 * first one if that is missing, or null when there are none yet.
 */
export function useCustomers(): { customers: RememberedCustomer[]; current: RememberedCustomer | null } {
  const { customers, currentId } = useSyncExternalStore(subscribe, read);
  return { customers, current: customers.find((c) => c.id === currentId) ?? customers[0] ?? null };
}

/**
 * Remembers a customer just created and makes them the current one. An entry with the same id is replaced: ids start
 * again from 1 on a fresh database, so a stored id can belong to someone else by now.
 */
export function addCustomer(customer: RememberedCustomer) {
  write({ customers: [...read().customers.filter((c) => c.id !== customer.id), customer], currentId: customer.id });
}

/**
 * Gives the customer remembered with this id and name their address, when they were remembered before the address was
 * kept. The others, their order and the current customer stay as they are.
 */
export function fillInAddress({ id, name, address }: Required<RememberedCustomer>) {
  const { customers, currentId } = read();
  const lacksIt = (c: RememberedCustomer) => c.id === id && c.name === name && c.address === undefined;
  if (customers.some(lacksIt)) write({ customers: customers.map((c) => (lacksIt(c) ? { ...c, address } : c)), currentId });
}

/** The customers created in this browser, oldest first, read outside React. */
export function readCustomers(): RememberedCustomer[] {
  return read().customers;
}

/** Makes a customer created in this browser the current one. */
export function switchCustomer(id: number) {
  write({ ...read(), currentId: id });
}
