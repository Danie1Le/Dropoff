import { Component, type ReactNode } from 'react';
import { errorBanner } from './banner';
import { secondaryButton } from './buttons';

/**
 * Catches an error while a page renders, so the page shows an error banner under the header instead of the whole app
 * going blank. The next `visit` (the location's key) tries again: the layout keys the boundary by the path only, so a
 * change of page number keeps the list it is changing.
 */
export class PageErrorBoundary extends Component<{ children: ReactNode; visit: string }, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override componentDidUpdate(previous: { visit: string }, { failed }: { failed: boolean }) {
    // Only an error already on screen: one thrown by this very visit stays.
    if (failed && this.state.failed && previous.visit !== this.props.visit) this.setState({ failed: false });
  }

  override render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div role="alert" className={errorBanner}>
        <p>This page could not be shown. Reload the page to try again.</p>
        <button
          type="button"
          className={`${secondaryButton} mt-4`}
          onClick={() => {
            window.location.reload();
          }}
        >
          Reload page
        </button>
      </div>
    );
  }
}
