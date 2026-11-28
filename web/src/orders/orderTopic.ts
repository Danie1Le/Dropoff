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
  | 'connectionTimeout'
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

/** Whether live tracking is connecting for the first time, connected (subscribed), or trying to connect again. */
export type Connection = 'connecting' | 'live' | 'reconnecting';

const STATUSES: readonly unknown[] = [...LIFECYCLE, 'CANCELLED'];

/** How long a connection attempt may take before it is given up (ms); a stalled handshake must not hold the page. */
const CONNECTION_TIMEOUT = 5000;

/**
 * Subscribes to the order's topic, `/topic/orders/{id}`, through `/ws` on this origin (ADR-0009) while `follow` is
 * true, and ends the subscription when it turns false or the page unmounts. It only subscribes: order-service's
 * StompClientGuard closes the connection on any other client command. The client reconnects by itself. Each time it
 * subscribes after the connection closed (a reconnect, or a first connection after failed attempts)
 * `onSubscribedAfterGap` runs, since messages sent while it was not subscribed are lost. A first attempt that neither
 * connects nor closes within `CONNECTION_TIMEOUT` counts as closed, so the page loads the order without waiting for it.
 * Reconnect delays double from 2 s up to 30 s while order-service stays down, and start again at 2 s once connected.
 */
export function useOrderTopic(
  orderId: number,
  follow: boolean,
  handlers: {
    onMessage: (message: LiveMessage) => void;
    onConnection: (connection: Connection) => void;
    onSubscribedAfterGap: () => void;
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
    const closed = () => {
      settled = true;
      closedBefore = true;
      latest.current.onConnection('reconnecting');
    };
    const client = createClient({
      brokerURL: `${window.location.origin.replace(/^http/, 'ws')}/ws`,
      connectionTimeout: CONNECTION_TIMEOUT,
      reconnectDelay: 2000,
      reconnectTimeMode: ReconnectionTimeMode.EXPONENTIAL,
      maxReconnectDelay: 30_000,
      onConnect: () => {
        settled = true;
        client.subscribe(`/topic/orders/${String(orderId)}`, (frame) => {
          const message = parseMessage(frame.body, orderId);
          if (message) latest.current.onMessage(message);
        });
        latest.current.onConnection('live');
        if (closedBefore) latest.current.onSubscribedAfterGap();
      },
      onWebSocketClose: closed,
    });
    client.activate();
    // The client's own timeout closes a stalled attempt and retries, but a socket that is slow to close must not hold
    // the order back either.
    const firstAttempt = setTimeout(() => {
      if (!settled) closed();
    }, CONNECTION_TIMEOUT);
    return () => {
      clearTimeout(firstAttempt);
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
