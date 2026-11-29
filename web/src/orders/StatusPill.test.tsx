import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { StatusPill } from './StatusPill';

describe('StatusPill', () => {
  it('shows the status as plain text, neither a status region nor a control', () => {
    render(<StatusPill label="Merchant accepted" />);

    expect(screen.getByText('Merchant accepted', { exact: true })).toBeVisible();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
