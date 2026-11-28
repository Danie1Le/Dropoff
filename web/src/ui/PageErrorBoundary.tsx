import { Component, type ReactNode } from 'react';
import { errorBanner } from './banner';
import { secondaryButton } from './buttons';

/**
 * Catches an error while a page renders, so the page shows an error banner under the header instead of the whole app
 * going blank. The layout keys it by the address, so moving to another page tries again.
 */
export class PageErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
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
