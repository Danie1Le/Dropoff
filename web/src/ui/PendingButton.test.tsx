import { render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { PendingButton } from './PendingButton';

describe('PendingButton', () => {
  it('is a plain button, with no status line, while nothing is pending', async () => {
    const onClick = vi.fn();
    render(
      <PendingButton pending={false} pendingText="Sending" onClick={onClick}>
        Send
      </PendingButton>,
    );

    const button = screen.getByRole('button', { name: 'Send' });
    expect(button).toHaveAttribute('type', 'button');
    expect(button).not.toHaveAttribute('aria-disabled', 'true');
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    await userEvent.setup({ delay: null }).click(button);
    expect(onClick).toHaveBeenCalledOnce();
  });

  it('says what is pending in a status line, and stays focusable but aria-disabled', () => {
    render(
      <PendingButton pending pendingText="Sending">
        Send
      </PendingButton>,
    );

    const button = screen.getByRole('button', { name: 'Send' });
    expect(screen.getByRole('status')).toHaveTextContent('Sending');
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).toBeEnabled();
  });

  it('keeps the pending line out of the status role on a page that has its one status region', () => {
    render(
      <PendingButton pending pendingText="Sending" announce={false}>
        Send
      </PendingButton>,
    );

    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.getByText('Sending')).toHaveAttribute('aria-live', 'polite');
  });

  it('mounts the polite line before anything is pending and fills it when pending starts', () => {
    const { container, rerender } = render(
      <PendingButton pending={false} pendingText="Sending" announce={false}>
        Send
      </PendingButton>,
    );

    const line = container.querySelector('[aria-live="polite"]');
    expect(line).not.toBeNull();
    expect(line).toBeEmptyDOMElement();

    rerender(
      <PendingButton pending pendingText="Sending" announce={false}>
        Send
      </PendingButton>,
    );

    expect(container.querySelector('[aria-live="polite"]')).toBe(line);
    expect(line).toHaveTextContent('Sending');
  });

  it('is aria-disabled while blocked, without a status line', () => {
    render(
      <PendingButton pending={false} pendingText="Sending" blocked>
        Send
      </PendingButton>,
    );

    expect(screen.getByRole('button', { name: 'Send' })).toHaveAttribute('aria-disabled', 'true');
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('is a submit button on request', () => {
    render(
      <PendingButton pending={false} pendingText="Sending" type="submit">
        Send
      </PendingButton>,
    );

    expect(screen.getByRole('button', { name: 'Send' })).toHaveAttribute('type', 'submit');
  });
});
