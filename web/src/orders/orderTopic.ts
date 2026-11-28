import { Client, type StompConfig } from '@stomp/stompjs';
import { createContext, useContext, useEffect, useRef } from 'react';
import { ACTORS, LIFECYCLE, type LiveMessage } from './liveTracking';

/** The part of a `@stomp/stompjs` client live tracking uses. */
export type StompClient = Pick<Client, 'activate' | 'deactivate' | 'subscribe'>;

/** The settings live tracking gives its STOMP client. */
export type StompClientConfig = Pick<StompConfig, 'brokerURL' | 'reconnectDelay' | 'onConnect' | 'onWebSocketClose'>;

/**
 * Where live tracking gets its STOMP client: a real one by default, a fake in screen tests (spec #163: STOMP is faked
 * at the client edge).
 */
export const StompContext = createContext<(config: StompClientConfig) => StompClient>((config) => new Client(config));

/** Whether live tracking is connecting for the first time, connected (subscribed), or trying to connect again. */
export type Connection = 'connecting' | 'live' | 'reconnecting';

const STATUSES: readonly unknown[] = [...LIFECYCLE, 'CANCELLED'];

/**
 * Subscribes to the order's topic, `/topic/orders/{id}`, through `/ws` on this origin (ADR-0009) while `follow` is
 * true, and ends the subscription when it turns false or the page unmounts. It only subscribes: order-service's
 * StompClientGuard closes the connection on any other client command. The client reconnects by itself. Each time it
 * subscribes after the connection closed (a reconnect, or a first connection after failed attempts)
 * `onSubscribedAfterGap` runs, since messages sent while it was not subscribed are lost.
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
    let closedBefore = false;
    const client = createClient({
      brokerURL: `${window.location.origin.replace(/^http/, 'ws')}/ws`,
      reconnectDelay: 2000,
      onConnect: () => {
        client.subscribe(`/topic/orders/${String(orderId)}`, (frame) => {
          const message = parseMessage(frame.body);
          if (message) latest.current.onMessage(message);
        });
        latest.current.onConnection('live');
        if (closedBefore) latest.current.onSubscribedAfterGap();
      },
      onWebSocketClose: () => {
        closedBefore = true;
        latest.current.onConnection('reconnecting');
      },
    });
    client.activate();
    return () => {
      void client.deactivate();
    };
  }, [createClient, orderId, follow]);
}

/** Reads a message from the topic, or `undefined` for anything that is not a well-formed STATUS or LOCATION message. */
function parseMessage(body: string): LiveMessage | undefined {
  let message: unknown;
  try {
    message = JSON.parse(body);
  } catch {
    return undefined;
  }
  if (typeof message !== 'object' || message === null) return undefined;
  const m = message as Record<string, unknown>;
  if (typeof m['at'] !== 'string' || typeof m['orderId'] !== 'number') return undefined;
  if (m['type'] === 'STATUS' && STATUSES.includes(m['status']) && (ACTORS as readonly unknown[]).includes(m['actor'])) {
    return message as LiveMessage;
  }
  if (m['type'] === 'LOCATION' && ['courierId', 'lat', 'lng'].every((key) => typeof m[key] === 'number')) {
    return message as LiveMessage;
  }
  return undefined;
}
