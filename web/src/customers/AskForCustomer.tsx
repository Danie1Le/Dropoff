import type { ComponentProps } from 'react';
import { Link, useLocation } from 'react-router';
import { textLink } from '../ui/link';
import { CREATE_CUSTOMER_PATH, createCustomerState } from './customerStore';

/**
 * One sentence on why a screen needs a customer, and Create customer, which comes back to this page afterwards. Also
 * for a stored customer the database no longer knows: stored customers outlive the database (`docker compose down
 * -v`). Any other paragraph props (a role, a class) go on the paragraph.
 */
export function AskForCustomer({ sentence, ...paragraph }: { sentence: string } & ComponentProps<'p'>) {
  const location = useLocation();
  return (
    <p {...paragraph}>
      {sentence}{' '}
      <Link to={CREATE_CUSTOMER_PATH} state={createCustomerState(location.pathname + location.search)} className={textLink}>
        Create customer
      </Link>
    </p>
  );
}
