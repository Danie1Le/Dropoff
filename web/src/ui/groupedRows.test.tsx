import { render, screen, within } from '@testing-library/react';
import { MemoryRouter, Link } from 'react-router';
import { describe, expect, it } from 'vitest';
import { Chevron } from './Chevron';
import { groupedList, groupedRow, rowLink } from './groupedRows';

/** Two rows built the way a screen builds them: a whole-row link, a second line and a trailing chevron. */
function renderRows() {
  render(
    <MemoryRouter>
      <ul className={groupedList}>
        {['Pizza Palace', 'Taco Stand'].map((name) => (
          <li key={name} className={`${groupedRow} flex items-center gap-3`}>
            <div className="min-w-0 flex-1">
              <Link to={`/${name}`} className={rowLink}>
                {name}
              </Link>
              <p>1 Main St</p>
            </div>
            <Chevron />
          </li>
        ))}
      </ul>
    </MemoryRouter>,
  );
}

describe('grouped rows', () => {
  it('keeps each row a list item whose link is named by its text alone', () => {
    renderRows();

    const links = screen.getAllByRole('listitem').map((row) => within(row).getByRole('link'));
    expect(links.map((link) => link.textContent)).toEqual(['Pizza Palace', 'Taco Stand']);
    for (const link of links) expect(link).toHaveAccessibleName(link.textContent);
  });

  it('hides the chevron from assistive technology and from the tab order', () => {
    renderRows();

    for (const row of screen.getAllByRole('listitem')) {
      const chevron = row.querySelector('svg');
      expect(chevron).toHaveAttribute('aria-hidden', 'true');
      expect(chevron).toHaveAttribute('focusable', 'false');
      expect(within(row).queryByRole('img')).not.toBeInTheDocument();
    }
  });

  it('makes the whole row the link: the row positions the link overlay that covers it', () => {
    // jsdom has no layout, so this checks the pairing the overlay depends on rather than a click on the row's edge.
    expect(groupedRow.split(' ')).toContain('relative');
    expect(rowLink.split(' ')).toEqual(expect.arrayContaining(['after:absolute', 'after:inset-0']));
  });

  it('draws the focus ring on the whole row, not on the link text, and keeps the link named by its text', () => {
    // The row shows a 2px ring inside its edge, with the list's corner radius, when its link is keyboard-focused...
    expect(groupedRow.split(' ')).toEqual(
      expect.arrayContaining([
        'has-focus-visible:outline-2',
        'has-focus-visible:-outline-offset-2',
        'has-focus-visible:outline-ink',
        'has-focus-visible:rounded-panel',
      ]),
    );
    // ...and the link gives up its own ring, which would only surround its text.
    expect(rowLink.split(' ')).toContain('focus-visible:outline-none');
  });

  it('gives rows the 64px minimum height and a hover that shows on the raised ground', () => {
    expect(groupedList.split(' ')).toEqual(expect.arrayContaining(['bg-raised', 'divide-y', 'divide-hairline']));
    expect(groupedRow.split(' ')).toEqual(expect.arrayContaining(['min-h-16', 'hover:bg-canvas']));
  });
});
