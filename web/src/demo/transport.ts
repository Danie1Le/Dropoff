import type { IFrame, IMessage, StompSubscription } from '@stomp/stompjs';
import type { StompClient, StompClientConfig } from '../orders/orderTopic';
import { problem, type DemoBackend } from './backend';

/**
 * A `fetch` for the typed clients that answers from the demo backend instead of the network, after `latencyMs`, so
 * the app's loading and pending states still show. The answers are Responses with the services' status codes and
 * bodies, so `dataOf` and `problemOf` read them as they read the real ones.
 */
export function demoFetch(backend: DemoBackend, latencyMs = 150): typeof fetch {
  return async (input, init) => {
    const request = input instanceof Request ? input : new Request(input, init);
    const text = request.method === 'GET' ? '' : await request.text();
    await new Promise((resolve) => setTimeout(resolve, latencyMs));
    let body: unknown;
    try {
      body = text ? JSON.parse(text) : undefined;
    } catch {
      return withUrl(problem(400, 'MALFORMED_REQUEST', 'The request body is not JSON.'), request.url);
    }
    return withUrl(backend.handle(request.method, new URL(request.url), request.headers, body), request.url);
  };
}

/** A Response made in code has an empty `url`; the app names the URL when a request fails. */
function withUrl(response: Response, url: string): Response {
  Object.defineProperty(response, 'url', { value: url });
  return response;
}

/**
 * How far back a new subscription catches up (ms): the order was loaded over REST just before, and a status change in
 * between would otherwise be missed. The tracking fold ignores anything it already knows.
 */
const CATCH_UP_MS = 2_000;

/**
 * A STOMP client for live tracking that plays order-service's broker in the browser: it connects at once, and every
 * `tickMs` pushes each subscribed order's new STATUS messages and its courier's LOCATION, the same JSON order-service
 * sends on `/topic/orders/{id}`.
 */
export function demoStomp(
  backend: DemoBackend,
  now: () => number = Date.now,
  tickMs = 1_000,
): (config: StompClientConfig) => StompClient {
  return (config) => {
    const subscriptions = new Map<string, { orderId: number; deliver: (message: IMessage) => void; since: number }>();
    let connecting: ReturnType<typeof setTimeout> | undefined;
    let ticking: ReturnType<typeof setInterval> | undefined;
    const tick = () => {
      const to = now();
      for (const subscription of subscriptions.values()) {
        for (const message of backend.messagesBetween(subscription.orderId, subscription.since, to)) {
          subscription.deliver({ body: JSON.stringify(message) } as IMessage);
        }
        subscription.since = to;
      }
    };
    return {
      activate: () => {
        connecting = setTimeout(() => {
          config.onConnect?.({} as IFrame);
          ticking = setInterval(tick, tickMs);
        }, 50);
      },
      deactivate: () => {
        clearTimeout(connecting);
        clearInterval(ticking);
        subscriptions.clear();
        return Promise.resolve();
      },
      subscribe: (topic, callback) => {
        const orderId = Number(/^\/topic\/orders\/(\d+)$/.exec(topic)?.[1]);
        subscriptions.set(topic, { orderId, deliver: callback, since: now() - CATCH_UP_MS });
        const subscription: StompSubscription = { id: topic, unsubscribe: () => subscriptions.delete(topic) };
        return subscription;
      },
    };
  };
}
