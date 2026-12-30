import { Client, ReconnectionTimeMode, type StompConfig } from '@stomp/stompjs';
import { createContext, useContext, useEffect, useRef } from 'react';
import { LIFECYCLE, type LiveMessage } from './liveTracking';
import { ACTORS } from './orderStatus';

/** The part of a `@stomp/stompjs` client live tracking uses. */
export type StompClient = Pick<Client, 'activate' | 'deactivate' | 'subscribe'>;

/** The settings live tracking gives its STOMP client. */
export type StompClientConfig = Pick<
  StompConfig,
  | 'brokerURL'
  | 'beforeConnect'
  | 'connectionTimeout'
  | 'heartbeatIncoming'
  | 'heartbeatOutgoing'
  | 'discardWebsocketOnCommFailure'
  | 'reconnectDelay'
  | 'reconnectTimeMode'
  | 'maxReconnectDelay'
  | 'onConnect'
  | 'onWebSocketClose'
>;

/**
 * Where live tracking gets its STOMP client: a real one by default, a fake in screen tests (spec #163: STOMP is faked
 * at the client edge).
 */
export const StompContext = createContext<(config: StompClientConfig) => StompClient>((config) => new Client(config));

/**
 * Whether live tracking is connecting for the first time, live (subscribed, with nothing missed), or trying to connect
 * again and catch up on what it missed.
 */
export type Connection = 'connecting' | 'live' | 'reconnecting';

const STATUSES: readonly unknown[] = [...LIFECYCLE, 'CANCELLED'];

/** How long a connection attempt may take before it is given up (ms); a stalled handshake must not hold the page. */
const CONNECTION_TIMEOUT = 5000;

/**
 * How often order-service sends a heartbeat (ms), as in its WebSocketConfig. After 20 s without a word from it, checked
 * every 10 s, the connection counts as closed.
 */
const SERVER_HEARTBEAT = 10_000;

/**
 * How often the page sends one (ms). order-service drops a connection after three of these without a word. In a tab
 * hidden for over 5 minutes Chrome runs timers only about once a minute, so at 10 s (dropped after 30) such a tab would
 * keep reconnecting and loading its order; at 30 s it has 90 s.
 */
const PAGE_HEARTBEAT = 30_000;

/** The first and the longest wait before connecting again (ms). A random wait of up to as much again is added. */
const RECONNECT_DELAY = 1000;
const MAX_RECONNECT_DELAY = 15_000;

/** After a gap the order is loaded again within this time (ms), at random. */
const CATCH_UP_SPREAD = 2000;

/** How long to wait before loading the order again when that load failed (ms), on top of the random time. */
const CATCH_UP_RETRY = 10_000;

/**
 * Subscribes to the order's topic, `/topic/orders/{id}`, through `/ws` on this origin (ADR-0009) while `follow` is
 * true, and ends the subscription when it turns false or the page unmounts. It only subscribes: order-service's
 * StompClientGuard closes the connection on any other client command. The client reconnects by itself. Each time it
 * subscribes after the connection closed (a reconnect, or a first connection after failed attempts)
 * `onSubscribedAfterGap` loads the order again, since messages sent while it was not subscribed are lost. The connection
 * is `live` only once that load has worked, so the page never says Live over a status it may have missed. A first
 * attempt that neither connects nor closes within `CONNECTION_TIMEOUT` counts as closed, so the page loads the order
 * without waiting for it.
 *
 * When order-service restarts, every open page loses its connection at once. The waits before connecting and before
 * loading are partly random, so they don't all come back at once: 1 to 2 s at first, doubling up to 15 to 30 s while
 * order-service stays down, and from the start again once connected.
 */
export function useOrderTopic(
  orderId: number,
  follow: boolean,
  handlers: {
    onMessage: (message: LiveMessage) => void;
    onConnection: (connection: Connection) => void;
    onSubscribedAfterGap: () => Promise<unknown>;
  },
) {
  const createClient = useContext(StompContext);
  // The latest handlers, so a re-render does not reconnect.
  const latest = useRef(handlers);
  useEffect(() => {
    latest.current = handlers;
  });

  useEffect(() => {
    if (!follow) return;
    let settled = false;
    let closedBefore = false;
    // How often the connection has closed since it last worked.
    let closes = 0;
    let catchingUp: ReturnType<typeof setTimeout> | undefined;
    const stopCatchingUp = () => {
      clearTimeout(catchingUp);
      catchingUp = undefined;
    };
    const catchUp = (after: number) => {
      const timer = setTimeout(
        () => {
          // A load that ends after the connection closed again says nothing about the next one.
          latest.current.onSubscribedAfterGap().then(
            () => {
              if (catchingUp === timer) latest.current.onConnection('live');
            },
            () => {
              if (catchingUp === timer) catchUp(CATCH_UP_RETRY);
            },
          );
        },
        after + Math.random() * CATCH_UP_SPREAD,
      );
      catchingUp = timer;
    };
    const closed = () => {
      settled = true;
      closedBefore = true;
      stopCatchingUp();
      latest.current.onConnection('reconnecting');
    };
    const client = createClient({
      brokerURL: `${window.location.origin.replace(/^http/, 'ws')}/ws`,
      connectionTimeout: CONNECTION_TIMEOUT,
      heartbeatIncoming: SERVER_HEARTBEAT,
      heartbeatOutgoing: PAGE_HEARTBEAT,
      // A dead connection never answers a close, and the browser waits for that answer; don't wait with it.
      discardWebsocketOnCommFailure: true,
      reconnectDelay: RECONNECT_DELAY,
      reconnectTimeMode: ReconnectionTimeMode.EXPONENTIAL,
      maxReconnectDelay: MAX_RECONNECT_DELAY,
      // Runs after the client's own wait, which is the same for every page.
      beforeConnect: async () => {
        if (closes === 0) return;
        const waited = Math.min(RECONNECT_DELAY * 2 ** (closes - 1), MAX_RECONNECT_DELAY);
        await new Promise((resolve) => setTimeout(resolve, Math.random() * waited));
      },
      onConnect: () => {
        settled = true;
        closes = 0;
        client.subscribe(`/topic/orders/${String(orderId)}`, (frame) => {
          const message = parseMessage(frame.body, orderId);
          if (message) latest.current.onMessage(message);
        });
        if (closedBefore) catchUp(0);
        else latest.current.onConnection('live');
      },
      onWebSocketClose: () => {
        closes += 1;
        closed();
      },
    });
    client.activate();
    // The client's own timeout closes a stalled attempt and retries, but a socket that is slow to close must not hold
    // the order back either.
    const firstAttempt = setTimeout(() => {
      if (!settled) closed();
    }, CONNECTION_TIMEOUT);
    return () => {
      clearTimeout(firstAttempt);
      stopCatchingUp();
      void client.deactivate();
    };
  }, [createClient, orderId, follow]);
}

/**
 * Reads a message from the topic, or `undefined` for anything that is not a well-formed STATUS or LOCATION message
 * about `orderId`: every field is checked, since the page draws them (an unreadable `at` would break the timeline).
 */
function parseMessage(body: string, orderId: number): LiveMessage | undefined {
  let message: unknown;
  try {
    message = JSON.parse(body);
  } catch {
    return undefined;
  }
  if (typeof message !== 'object' || message === null) return undefined;
  const m = message as Record<string, unknown>;
  if (m['orderId'] !== orderId || typeof m['at'] !== 'string' || Number.isNaN(Date.parse(m['at']))) return undefined;
  if (m['type'] === 'STATUS' && STATUSES.includes(m['status']) && (ACTORS as readonly unknown[]).includes(m['actor'])) {
    return message as LiveMessage;
  }
  if (
    m['type'] === 'LOCATION' &&
    Number.isInteger(m['courierId']) &&
    ['lat', 'lng'].every((key) => Number.isFinite(m[key]))
  ) {
    return message as LiveMessage;
  }
  return undefined;
}
