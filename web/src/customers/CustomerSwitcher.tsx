import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { textLink } from '../ui/link';
import { colorChange } from '../ui/motion';
import { CREATE_CUSTOMER_PATH, createCustomerState, switchCustomer, useCustomers } from './customerStore';

/** A row of the switcher's menu, on the canvas: it takes the raised ground under the pointer and while pressed. */
const menuRowPress = `${colorChange} hover:bg-raised active:bg-raised`;

/**
 * The current customer in the header. Its menu lists every customer created in this browser to switch to, and links
 * to Create customer; with no customers yet it is that link alone. Create customer comes back to the page it was
 * opened from, so a menu keeps the quantities chosen when the customer changes (#167).
 */
export function CustomerSwitcher() {
  const { customers, current } = useCustomers();
  const location = useLocation();
  // Opened on Create customer itself, it keeps where that page goes back to.
  const createState =
    location.pathname === CREATE_CUSTOMER_PATH
      ? (location.state as unknown)
      : createCustomerState(location.pathname + location.search);
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const closeOutside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', closeOutside);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
    };
  }, [open]);

  if (!current) {
    return (
      // On phones a plus disc stands for the link, as the initials disc does for the customer, so the header stays one row.
      <Link
        to={CREATE_CUSTOMER_PATH}
        state={createState}
        className={`${textLink} inline-flex min-h-11 min-w-11 items-center justify-center`}
      >
        <span aria-hidden="true" className={`${disc} sm:hidden`}>
          <svg viewBox="0 0 16 16" width="16" height="16">
            <path d="M4 8h8M8 4v8" fill="none" stroke="currentColor" strokeWidth="1.5" />
          </svg>
        </span>
        <span className="max-sm:sr-only">Create customer</span>
      </Link>
    );
  }

  return (
    <div
      ref={root}
      // On phones the menu spans the header (a sheet) rather than hanging off the toggle, which may sit at either edge.
      className="sm:relative"
      // No relatedTarget means focus went nowhere on the page (another window, a click), so the menu stays.
      onBlur={(event) => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && open) {
          setOpen(false);
          toggle.current?.focus();
        }
      }}
    >
      <button
        ref={toggle}
        type="button"
        aria-expanded={open}
        aria-controls="customer-menu"
        onClick={() => {
          setOpen(!open);
        }}
        // On phones the button is the initials disc alone, in a 44px target; its name still says who the customer is.
        className="inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-control"
      >
        <span className="sr-only">Customer</span>{' '}
        <span aria-hidden="true" className={`${disc} text-footnote font-semibold`}>
          {initials(current.name)}
        </span>
        {/* A long name is cut here to keep the header one row; the menu shows it whole. */}
        <span className="max-w-40 truncate font-semibold max-sm:sr-only md:max-w-56">{current.name}</span>
        <svg
          aria-hidden="true"
          viewBox="0 0 16 16"
          width="16"
          height="16"
          className={open ? 'rotate-180 max-sm:hidden' : 'max-sm:hidden'}
        >
          <path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.5" />
        </svg>
      </button>
      {open && (
        <div
          id="customer-menu"
          className="absolute inset-x-4 z-10 mt-2 rounded-panel border border-hairline bg-canvas p-2 sm:inset-x-auto sm:top-full sm:right-0 sm:w-72"
        >
          <p className="px-3 py-2 text-footnote text-ink-2">Switch customer</p>
          <ul>
            {customers.map((customer) => {
              const isCurrent = customer.id === current.id;
              return (
                <li key={customer.id}>
                  <button
                    type="button"
                    aria-current={isCurrent ? 'true' : undefined}
                    onClick={() => {
                      switchCustomer(customer.id);
                      setOpen(false);
                    }}
                    className={`flex min-h-11 w-full items-center justify-between gap-2 rounded-control px-3 py-2 text-left ${menuRowPress} aria-[current=true]:font-semibold`}
                  >
                    <span className="min-w-0">{customer.name}</span>
                    {isCurrent && (
                      <svg aria-hidden="true" viewBox="0 0 16 16" width="16" height="16" className="shrink-0">
                        <path d="M3 8.5l3 3 7-7" fill="none" stroke="currentColor" strokeWidth="1.5" />
                      </svg>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
          <div className="mt-2 border-t border-hairline pt-2">
            <Link
              to={CREATE_CUSTOMER_PATH}
              state={createState}
              onClick={() => {
                setOpen(false);
              }}
              className={`${textLink} flex min-h-11 items-center rounded-control px-3 ${menuRowPress}`}
            >
              Create customer
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}

/** The 32px round ground, on the raised fill, for the customer's initials and the Create customer plus. */
const disc = 'inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-raised';

const segmenter = new Intl.Segmenter();

/** "SL" for "Sam Lee": the first letters of the first and last words of a name, or of its only word. */
function initials(name: string): string {
  const words = name.trim().split(/\s+/);
  const firstAndLast = words.length > 1 ? [words[0], words.at(-1)] : words;
  return firstAndLast
    .map((word = '') => Array.from(segmenter.segment(word))[0]?.segment ?? '')
    .join('')
    .toUpperCase();
}
