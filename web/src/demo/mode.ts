/**
 * Whether this is the demo build (`VITE_DEMO=1`): the app talks to an in-browser simulation of the services instead
 * of the network. Vite inlines the value, so the normal build leaves the demo code out.
 */
export const DEMO = import.meta.env.VITE_DEMO === '1';
