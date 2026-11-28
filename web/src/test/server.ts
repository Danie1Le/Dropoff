import { setupServer } from 'msw/node';

/** The fake network every screen test runs against: each test adds the handlers it needs with `server.use`. */
export const server = setupServer();
