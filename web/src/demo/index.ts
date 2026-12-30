import type { StompClient, StompClientConfig } from '../orders/orderTopic';
import { addCustomer, fillInAddress, readCustomers } from '../customers/customerStore';
import { DEMO_CUSTOMER, DemoBackend } from './backend';
import { demoFetch, demoStomp } from './transport';

const KEY = 'dropoff.demo';

/** Local storage, where the demo keeps the customers and orders made on this browser. */
const browserStorage = {
  load: () => localStorage.getItem(KEY),
  save: (text: string) => {
    localStorage.setItem(KEY, text);
  },
};

// Made on first use, so importing this module does nothing: the normal build drops it.
let backend: DemoBackend | undefined;

function demo(): DemoBackend {
  backend ??= new DemoBackend(Date.now, browserStorage);
  return backend;
}

/** The `fetch` the typed clients use in the demo build. */
export const demoApiFetch: typeof fetch = (input, init) => demoFetch(demo())(input, init);

/** The STOMP client live tracking uses in the demo build. */
export function demoStompClient(config: StompClientConfig): StompClient {
  return demoStomp(demo())(config);
}

/**
 * Makes the demo's own customer the current one on a first visit, so a visitor can order straight away. For a visitor
 * from before addresses were kept, fills in that customer's address.
 */
export function rememberDemoCustomer() {
  const { id, name, address } = DEMO_CUSTOMER;
  if (readCustomers().length === 0) addCustomer({ id, name, address });
  else fillInAddress({ id, name, address });
}
