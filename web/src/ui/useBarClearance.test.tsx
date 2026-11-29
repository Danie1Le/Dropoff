import { render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useBarClearance } from './useBarClearance';

/** A ResizeObserver whose callback the test fires by hand. */
class FakeResizeObserver {
  static instances: FakeResizeObserver[] = [];
  disconnected = false;
  constructor(readonly callback: () => void) {
    FakeResizeObserver.instances.push(this);
  }
  observe() {}
  unobserve() {}
  disconnect() {
    this.disconnected = true;
  }
}

function Bar() {
  const ref = useBarClearance<HTMLDivElement>();
  return <div ref={ref}>bar</div>;
}

const clearance = () => document.documentElement.style.getPropertyValue('--bar-clearance');

describe('useBarClearance', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    FakeResizeObserver.instances = [];
  });

  it("publishes the bar's height, follows it as it resizes and removes it with the bar", () => {
    vi.stubGlobal('ResizeObserver', FakeResizeObserver);
    let height = 73;
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(() => height);

    const { unmount } = render(<Bar />);
    expect(clearance()).toBe('73px');

    height = 128;
    FakeResizeObserver.instances[0]?.callback();
    expect(clearance()).toBe('128px');

    unmount();
    expect(FakeResizeObserver.instances[0]?.disconnected).toBe(true);
    expect(clearance()).toBe('');
  });
});
