import type { IFrame, IMessage } from '@stomp/stompjs';
import { act } from '@testing-library/react';
import type { StompClient, StompClientConfig } from '../orders/orderTopic';

/**
 * A fake STOMP client for screen tests (spec #163: STOMP is faked at the client edge). The app builds its client with
 * `create`; the test plays the broker: connect, drop the connection, and push messages to the subscribed topic. By
 * default each client connects as soon as the app activates it; with `autoConnect: false` the test calls `connect()`.
 */
export class FakeStomp {
  /** The broker URL the app connected to last. */
  brokerURL: string | undefined;
  /** Every topic subscribed to, in order, across reconnects. */
  readonly subscriptions: string[] = [];
  /** Whether the app's client is activated and not yet deactivated. */
  active = false;

  /** The settings the app built its client with last. */
  config: StompClientConfig = {};
  private readonly listeners = new Map<string, (message: IMessage) => void>();
  private readonly autoConnect: boolean;
  private readonly onSubscribe: (topic: string) => void;

  constructor({
    autoConnect = true,
    onSubscribe = () => {},
  }: { autoConnect?: boolean; onSubscribe?: (topic: string) => void } = {}) {
    this.autoConnect = autoConnect;
    this.onSubscribe = onSubscribe;
  }

  /** Builds a client the way `@stomp/stompjs`' `new Client(config)` does. */
  readonly create = (config: StompClientConfig): StompClient => {
    this.config = config;
    this.brokerURL = config.brokerURL;
    return {
      activate: () => {
        this.active = true;
        if (this.autoConnect) this.config.onConnect?.({} as IFrame);
      },
      deactivate: () => {
        this.active = false;
        this.listeners.clear();
        return Promise.resolve();
      },
      subscribe: (topic, callback) => {
        this.subscriptions.push(topic);
        this.listeners.set(topic, callback);
        this.onSubscribe(topic);
        return { id: topic, unsubscribe: () => this.listeners.delete(topic) };
      },
    };
  };

  /** The broker accepts the connection (first time or after a drop). */
  connect() {
    act(() => {
      this.config.onConnect?.({} as IFrame);
    });
  }

  /** The WebSocket closes; the client will try again. */
  drop() {
    act(() => {
      this.listeners.clear();
      this.config.onWebSocketClose?.(new CloseEvent('close'));
    });
  }

  /** The broker pushes `message` (an object is sent as JSON, a string as is) to every subscriber of `topic`. */
  send(message: object | string, topic = '/topic/orders/1042') {
    const body = typeof message === 'string' ? message : JSON.stringify(message);
    act(() => {
      this.listeners.get(topic)?.({ body } as IMessage);
    });
  }
}
