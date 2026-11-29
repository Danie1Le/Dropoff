import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { StatusPill } from './StatusPill';

describe('StatusPill', () => {
  it('shows the status as quiet text with no pill around it', () => {
    render(<StatusPill label="Merchant accepted" />);

    const status = screen.getByText('Merchant accepted', { exact: true });
    expect(status).toHaveClass('text-ink-2');
    expect(status.className).not.toMatch(/\b(border|bg-|rounded)/);
  });
});
