import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { GroupedLoadingRows } from './LoadingRows';

describe('GroupedLoadingRows', () => {
  it('tells screen readers what is loading and hides the placeholder rows from them', () => {
    const { container } = render(<GroupedLoadingRows label="Loading orders" rows={4} />);

    expect(screen.getByRole('status')).toHaveTextContent('Loading orders');
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
    const lists = container.querySelectorAll('ul');
    expect(lists).toHaveLength(1);
    expect(lists[0]?.querySelectorAll('li')).toHaveLength(4);
  });

  it('draws one list per column, each with the rows asked for', () => {
    const { container } = render(<GroupedLoadingRows label="Loading merchants" rows={3} lists={2} />);

    const lists = [...container.querySelectorAll('ul')];
    expect(lists.map((list) => list.querySelectorAll('li').length)).toEqual([3, 3]);
    expect(screen.getAllByRole('status')).toHaveLength(1);
  });
});
