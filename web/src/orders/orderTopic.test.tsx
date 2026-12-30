import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useOrderTopic, type Connection } from './orderTopic';

/** A browser WebSocket the test plays the server of. `close()` is never answered, as on a connection that has died. */
class FakeSocket {
  static readonly opened: { socket: FakeSocket; at: number }[] = [];
  readyState = 0;
  readonly sent: string[] = [];
  onopen?: () => void;
  onclose?: (event: unknown) => void;
  onmessage?: (event: { data: string }) => void;

  constructor(readonly url: string) {
    FakeSocket.opened.push({ socket: this, at: Date.now() });
  }

  send(data: string) {
    this.sent.push(data);
  }

  close() {
    this.readyState = 2;
  }

  /** order-service accepts the connection, with the heartbeats it offers. */
  accept() {
    act(() => {
      this.readyState = 1;
      this.onopen?.();
      this.receive('CONNECTED\nversion:1.2\nheart-beat:10000,10000\n\n\0');
    });
  }

  receive(data: string) {
    act(() => this.onmessage?.({ data }));
  }

  /** The connection closes the normal way, for example because order-service stopped. */
  drop() {
    act(() => {
      this.readyState = 3;
      this.onclose?.({ code: 1006 });
    });
  }
}

const socket = (index: number) => {
  const opened = FakeSocket.opened[index];
  if (!opened) throw new Error(`no connection ${String(index)} yet`);
  return opened;
};

const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

/** An order page's live tracking over the real STOMP client; `reload` answers the load after a gap. */
function openPage(reload: () => Promise<void> = () => Promise.resolve()) {
  const seen: Connection[] = [];
  const onSubscribedAfterGap = vi.fn(reload);
  const { unmount } = renderHook(() => {
    useOrderTopic(1042, true, {
      onMessage: () => {},
      onConnection: (connection) => seen.push(connection),
      onSubscribedAfterGap,
    });
  });
  return { seen, onSubscribedAfterGap, unmount };
}

describe('live tracking over a real STOMP client', () => {
  beforeEach(() => {
    FakeSocket.opened.length = 0;
    vi.useFakeTimers();
    vi.stubGlobal('WebSocket', FakeSocket);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('notices within 30 s that the connection died without closing', async () => {
    const { seen, unmount } = openPage();
    await wait(0);
    socket(0).socket.accept();
    expect(seen).toEqual(['live']);

    await wait(30_100);

    expect(seen).toEqual(['live', 'reconnecting']);
    unmount();
  });

  it('sends a heartbeat every 30 s, and stays live on a quiet order while the server sends its own', async () => {
    const { seen, unmount } = openPage();
    await wait(0);
    socket(0).socket.accept();
    // What it announces: its own heartbeats every 30 s, which the broker waits three times for, and the server's every 10.
    expect(socket(0).socket.sent).toEqual([expect.stringContaining('\nheart-beat:30000,10000\n'), expect.any(String)]);
    const before = socket(0).socket.sent.length;

    for (let i = 0; i < 6; i++) {
      await wait(10_000);
      socket(0).socket.receive('\n');
    }

    expect(socket(0).socket.sent.slice(before)).toEqual(['\n', '\n']);
    expect(seen).toEqual(['live']);
    unmount();
  });

  it('spreads the next attempts of pages that lost their connection at the same moment', async () => {
    const random = vi.spyOn(Math, 'random');
    const pages = [openPage(), openPage()];
    await wait(0);
    for (const index of [0, 1]) socket(index).socket.accept();
    random.mockReturnValueOnce(0.1).mockReturnValueOnce(0.9);
    const lostAt = Date.now();
    for (const index of [0, 1]) socket(index).socket.drop();

    await wait(2_000);

    expect(FakeSocket.opened.slice(2).map(({ at }) => at - lostAt)).toEqual([1_100, 1_900]);
    for (const { unmount } of pages) unmount();
  });

  it('gives up an attempt that stalls for 5 s and tries again', async () => {
    const { seen, unmount } = openPage();
    await wait(0);

    await wait(5_000);
    expect(seen).toContain('reconnecting');
    await wait(2_000);

    expect(FakeSocket.opened).toHaveLength(2);
    unmount();
  });

  it('waits longer after each failed attempt, up to 30 s', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.999);
    const { unmount } = openPage();
    await wait(0);
    socket(0).socket.accept();
    const waits: number[] = [];
    for (let i = 0; i < 6; i++) {
      const lostAt = Date.now();
      socket(i).socket.drop();
      while (FakeSocket.opened.length === i + 1) await wait(100);
      waits.push(Math.round((socket(i + 1).at - lostAt) / 1000));
    }

    expect(waits).toEqual([2, 4, 8, 16, 30, 30]);
    unmount();
  });

  it('says Reconnecting until the order has been loaded again, and tries again if that fails', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const { seen, onSubscribedAfterGap, unmount } = openPage();
    onSubscribedAfterGap.mockRejectedValueOnce(new Error('order-service is still starting'));
    await wait(0);
    socket(0).socket.accept();
    socket(0).socket.drop();
    await wait(1_500);
    socket(1).socket.accept();
    expect(onSubscribedAfterGap).not.toHaveBeenCalled();

    await wait(1_000);
    expect(onSubscribedAfterGap).toHaveBeenCalledTimes(1);
    expect(seen).toEqual(['live', 'reconnecting']);

    socket(1).socket.receive('\n');
    await wait(11_000);
    expect(onSubscribedAfterGap).toHaveBeenCalledTimes(2);
    expect(seen).toEqual(['live', 'reconnecting', 'live']);
    unmount();
  });

  it('does not say Live for a reload that ends after the connection closed again', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    let loaded = () => {};
    const { seen, unmount } = openPage(() => new Promise((resolve) => (loaded = resolve)));
    await wait(0);
    socket(0).socket.accept();
    socket(0).socket.drop();
    await wait(1_100);
    socket(1).socket.accept();
    await wait(100);
    socket(1).socket.drop();

    loaded();
    await wait(0);

    expect(seen).toEqual(['live', 'reconnecting', 'reconnecting']);
    unmount();
  });
});
