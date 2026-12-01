import type { StompClient, StompClientConfig } from '../orders/orderTopic';
import { addCustomer, readCustomers } from '../customers/customerStore';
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
let api: typeof fetch | undefined;
let live: ((config: StompClientConfig) => StompClient) | undefined;

function demo(): DemoBackend {
  backend ??= new DemoBackend(Date.now, browserStorage);
  return backend;
}

/** The `fetch` the typed clients use in the demo build. */
export const demoApiFetch: typeof fetch = (input, init) => {
  api ??= demoFetch(demo());
  return api(input, init);
};

/** The STOMP client live tracking uses in the demo build. */
export function demoStompClient(config: StompClientConfig): StompClient {
  live ??= demoStomp(demo());
  return live(config);
}

/** Makes the demo's own customer the current one on a first visit, so a visitor can order straight away. */
export function rememberDemoCustomer() {
  if (readCustomers().length === 0) addCustomer({ id: DEMO_CUSTOMER.id, name: DEMO_CUSTOMER.name });
}
